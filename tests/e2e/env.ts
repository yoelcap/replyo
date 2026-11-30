import { execSync } from "node:child_process";

/**
 * Connection details of the LOCAL Supabase stack (`npx supabase start`).
 * E2E tests create and delete users, so they must never run against a hosted
 * project: anything that is not localhost is refused.
 */
export interface LocalSupabase {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

let cached: LocalSupabase | null = null;

export function localSupabase(): LocalSupabase {
  if (cached) return cached;

  let url = process.env.E2E_SUPABASE_URL;
  let anonKey = process.env.E2E_SUPABASE_ANON_KEY;
  let serviceRoleKey = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    let status: Record<string, string>;
    try {
      const out = execSync("npx supabase status -o json", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      status = JSON.parse(out.slice(out.indexOf("{")));
    } catch {
      throw new Error("Local Supabase is not running. Start it with `npx supabase start`.");
    }
    url = status.API_URL;
    anonKey = status.ANON_KEY;
    serviceRoleKey = status.SERVICE_ROLE_KEY;
  }

  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Refusing to run E2E tests against a non-local Supabase (${host}).`);
  }

  cached = { url, anonKey, serviceRoleKey };
  return cached;
}

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const MOCK_ANTHROPIC_PORT = Number(process.env.MOCK_ANTHROPIC_PORT ?? 4010);
export const BASE_URL = `http://localhost:${E2E_PORT}`;
export const MOCK_ANTHROPIC_URL = `http://127.0.0.1:${MOCK_ANTHROPIC_PORT}`;

/** Credentials of the demo user created by supabase/seed.sql. */
export const DEMO = { email: "demo@ansai.local", password: "ansai-demo-local" };

export const MODELS = { complex: "claude-e2e-complex", simple: "claude-e2e-simple" };
