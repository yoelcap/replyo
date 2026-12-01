import { test, expect } from "@playwright/test";

test.describe("Landing and public demo", () => {
  test("the landing page loads", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Ansai/);
    await expect(page.getByTestId("demo-login").first()).toBeVisible();
  });

  test("'Probar demo' opens the Taberna El Faro dashboard with the demo banner", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("demo-login").first().click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId("demo-banner")).toBeVisible();
    await expect(page.getByText("Taberna El Faro").first()).toBeVisible();

    // Alerts come from rules over the seeded reviews, not from mock data:
    // the 1★ review from 3.4 days ago is pending → overdue alert.
    await expect(page.getByText("lleva más de 48 h sin responder")).toBeVisible();
    // 7 pending reviews in the seed.
    await expect(page.getByText("Reseñas pendientes", { exact: false }).first()).toBeVisible();
  });

  test("the beta form continues to sign-up with the email pre-filled", async ({ page }) => {
    await page.goto("/#cta");
    const cta = page.locator("#cta");
    await cta.getByRole("textbox").fill("chef@example.be");
    await cta.getByRole("button", { name: /Solicitar/ }).click();

    await expect(page).toHaveURL(/\/signup\?email=chef%40example\.be$/);
    await expect(page.getByLabel("Email")).toHaveValue("chef@example.be");
  });
});
