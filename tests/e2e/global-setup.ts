import { E2E_EMAIL_DOMAIN, admin, demoBusinessId } from "./helpers";

/**
 * Runs once before the suite, against the LOCAL Supabase only (see env.ts):
 * removes users left by previous runs, empties the AI ledger and restores the
 * demo business to its seed state.
 */
export default async function globalSetup() {
  const db = admin();

  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(`@${E2E_EMAIL_DOMAIN}`)) {
        await db.auth.admin.deleteUser(user.id); // cascades to business, reviews, ledger
      }
    }
    if (data.users.length < 200) break;
  }

  const { error: ledgerError } = await db.from("ai_generations").delete().gte("id", 0);
  if (ledgerError) throw ledgerError;

  const { error: resetError } = await db.rpc("reset_demo_data", { p_business_id: await demoBusinessId() });
  if (resetError) throw resetError;
}
