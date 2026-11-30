import { test, expect, type Page } from "@playwright/test";
import { BASE_URL } from "./env";
import { createOwner } from "./helpers";

const MAILPIT = "http://127.0.0.1:54324";

async function submitLogin(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
}

function expectOnOwnOrigin(page: Page) {
  expect(new URL(page.url()).origin).toBe(BASE_URL);
}

test.describe("Redirects", () => {
  test("a private route without a session redirects to /login and back after login", async ({ page }) => {
    const owner = await createOwner();
    await page.goto("/reviews?tab=pending");
    await expect(page).toHaveURL(`${BASE_URL}/login?redirect=%2Freviews%3Ftab%3Dpending`);

    await submitLogin(page, owner.email, owner.password);
    await expect(page).toHaveURL(`${BASE_URL}/reviews?tab=pending`);
  });

  for (const target of ["//evil.com", "https://evil.com", "/\\evil.com"]) {
    test(`open redirect: /login?redirect=${target} stays on the site`, async ({ page }) => {
      const owner = await createOwner();
      await page.goto(`/login?redirect=${encodeURIComponent(target)}`);
      await submitLogin(page, owner.email, owner.password);

      await expect(page).toHaveURL(/\/dashboard$/);
      expectOnOwnOrigin(page);
    });
  }

  test("open redirect: /auth/callback with an invalid code and next=https://evil.com stays on the site", async ({ page }) => {
    await page.goto("/auth/callback?code=invalid&next=https://evil.com");
    await expect(page).toHaveURL(/\/login\?error=auth_callback_failed/);
    expectOnOwnOrigin(page);
  });

  test("open redirect: a VALID auth code with next=https://evil.com lands on /dashboard", async ({ page }) => {
    // Real PKCE flow: request a password-reset email (local Supabase delivers
    // it to Mailpit), then follow its link with the `next` parameter swapped
    // for an external URL. The callback exchanges a genuine code, so this
    // exercises the success branch, not just the error path.
    const owner = await createOwner();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByRole("button", { name: "Enviar enlace" }).click();
    await expect(page.getByText("Revisa tu email")).toBeVisible();

    let link: string | undefined;
    await expect
      .poll(
        async () => {
          const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${owner.email}`)}`);
          const { messages } = (await search.json()) as { messages: { ID: string }[] };
          if (!messages?.length) return false;
          const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string };
          link = msg.Text.match(/https?:\/\/\S+\/auth\/v1\/verify\S+/)?.[0];
          return Boolean(link);
        },
        { timeout: 15_000 }
      )
      .toBe(true);

    const verify = new URL(link!.replace(/&amp;/g, "&"));
    verify.searchParams.set("redirect_to", `${BASE_URL}/auth/callback?next=${encodeURIComponent("https://evil.com")}`);
    await page.goto(verify.toString());

    await expect(page).toHaveURL(`${BASE_URL}/dashboard`);
  });
});
