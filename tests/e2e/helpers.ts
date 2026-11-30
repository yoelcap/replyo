import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";
import { DEMO, MOCK_ANTHROPIC_URL, localSupabase } from "./env";

export const E2E_EMAIL_DOMAIN = "e2e.ansai.local";
export const PASSWORD = "e2e-Password-123";

let adminClient: SupabaseClient | null = null;

/** Service-role client for the LOCAL stack (bypasses RLS). */
export function admin(): SupabaseClient {
  if (!adminClient) {
    const { url, serviceRoleKey } = localSupabase();
    adminClient = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return adminClient;
}

/** A browser-role client signed in as `email` (subject to RLS). */
export async function userClient(email: string, password: string): Promise<SupabaseClient> {
  const { url, anonKey } = localSupabase();
  const client = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

export interface SeedReview {
  customer: string;
  rating: number;
  text: string;
  daysAgo: number;
  status?: "pending" | "approved" | "rejected";
  language?: string;
  reply?: string | null;
  replyStatus?: "generated" | "edited" | "approved" | "rejected" | "generation_failed";
}

/** Reviews for a typical owner: every status, a range of ratings. */
export const DEFAULT_REVIEWS: SeedReview[] = [
  { customer: "Ana López", rating: 5, daysAgo: 0.5, text: "Comida excelente y un servicio muy amable. Volveremos seguro.", reply: "¡Gracias, Ana! Nos alegra que disfrutaras." },
  { customer: "Bruno Díaz", rating: 1, daysAgo: 3, text: "Esperamos una hora por los platos y nadie nos dio explicaciones.", reply: "Bruno, sentimos mucho la espera." },
  { customer: "Elena Gil", rating: 4, daysAgo: 1, text: "Muy buen ambiente, aunque la música estaba algo alta.", reply: null },
  { customer: "Carla Ruiz", rating: 3, daysAgo: 10, status: "approved", text: "Correcto sin más, el postre fue lo mejor de la noche.", reply: "Gracias, Carla.", replyStatus: "approved" },
  { customer: "David Peña", rating: 2, daysAgo: 20, status: "rejected", text: "Caro para lo que ofrecen y el local estaba muy lleno.", reply: "Gracias por tu opinión, David.", replyStatus: "rejected" },
];

export interface TestOwner {
  email: string;
  password: string;
  userId: string;
  businessId: string;
  businessName: string;
}

/**
 * Creates an onboarded user with their own business and reviews. Every test
 * gets a fresh owner, so tests are independent and can run in parallel.
 */
export async function createOwner(
  opts: { reviews?: SeedReview[]; businessName?: string } = {}
): Promise<TestOwner> {
  const db = admin();
  const email = `owner-${randomUUID().slice(0, 8)}@${E2E_EMAIL_DOMAIN}`;
  const businessName = opts.businessName ?? "Bistro E2E";

  const { data: created, error } = await db.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: "E2E Owner" },
  });
  if (error || !created.user) throw error ?? new Error("createUser returned no user");
  const userId = created.user.id;

  const { data: business, error: bizError } = await db
    .from("businesses")
    .insert({ user_id: userId, name: businessName, type: "restaurant", city: "Gent", country: "BE" })
    .select("id")
    .single();
  if (bizError) throw bizError;

  // The profile row is created by the on_auth_user_created trigger.
  const { error: profileError } = await db
    .from("profiles")
    .update({ onboarded: true, current_business_id: business.id, full_name: "E2E Owner" })
    .eq("id", userId);
  if (profileError) throw profileError;

  await seedReviews(business.id, opts.reviews ?? DEFAULT_REVIEWS);
  return { email, password: PASSWORD, userId, businessId: business.id, businessName };
}

export async function seedReviews(businessId: string, reviews: SeedReview[]): Promise<void> {
  const db = admin();
  for (const r of reviews) {
    const date = new Date(Date.now() - r.daysAgo * 86_400_000).toISOString();
    const { data: row, error } = await db
      .from("reviews")
      .insert({
        business_id: businessId,
        customer_name: r.customer,
        rating: r.rating,
        text: r.text,
        language: r.language ?? "es",
        source: "google",
        review_date: date,
        status: r.status ?? "pending",
      })
      .select("id")
      .single();
    if (error) throw error;
    if (r.reply) {
      const replyStatus = r.replyStatus ?? "generated";
      const { error: respError } = await db.from("responses").insert({
        review_id: row.id,
        text: r.reply,
        status: replyStatus,
        model_used: "claude-e2e-simple",
        approved_at: replyStatus === "approved" ? new Date(Date.parse(date) + 3 * 3_600_000).toISOString() : null,
      });
      if (respError) throw respError;
    }
  }
}

/** Fills the user's AI ledger so the next generation hits the daily limit. */
export async function exhaustDailyQuota(owner: TestOwner, count = 30): Promise<void> {
  const rows = Array.from({ length: count }, () => ({
    user_id: owner.userId,
    business_id: owner.businessId,
    is_demo: false,
    created_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  }));
  const { error } = await admin().from("ai_generations").insert(rows);
  if (error) throw error;
}

export async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function loginAsDemo(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("demo-login").first().click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function demoBusinessId(): Promise<string> {
  const { data, error } = await admin().from("businesses").select("id").eq("is_demo", true).single();
  if (error) throw error;
  return data.id as string;
}

export { DEMO };

/** Models requested from the Anthropic mock since the last reset. */
export async function mockRequests(): Promise<{ model: string; userText: string }[]> {
  const res = await fetch(`${MOCK_ANTHROPIC_URL}/__requests`);
  return res.json();
}
