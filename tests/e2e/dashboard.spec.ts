import { test, expect } from "@playwright/test";
import { createOwner, login } from "./helpers";

test.describe("Dashboard", () => {
  test("a new account without reviews sees an onboarding empty state", async ({ page }) => {
    const owner = await createOwner({ reviews: [] });
    await login(page, owner.email, owner.password);

    const empty = page.getByTestId("dashboard-empty");
    await expect(empty).toBeVisible();
    await expect(empty.getByRole("link", { name: /Añade una reseña/ })).toHaveAttribute("href", "/reviews");

    await page.goto("/insights");
    await expect(page.getByText("Aún no tienes reseñas. Añade tu primera reseña para ver el análisis.")).toBeVisible();
  });

  test("KPIs and alerts are computed from the account's own reviews", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);

    // DEFAULT_REVIEWS: 3 pending, one of them 1★ and 3 days old.
    await expect(page.getByText("lleva más de 48 h sin responder")).toBeVisible();
    await expect(page.getByText("1 urgente", { exact: false })).toBeVisible();
    // Average of 5, 1, 4, 3, 2.
    await expect(page.getByText("3.0", { exact: true })).toBeVisible();
    // Carla's reply was approved 3 h after her review. This KPI was always "—"
    // because the embedded `responses` object was read as an array.
    await expect(page.getByText("3.0h", { exact: true })).toBeVisible();
  });

  test("insights lists critical reviews from real data", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);
    await page.goto("/insights");

    const critical = page.getByTestId("critical-reviews");
    await expect(critical).toContainText("Esperamos una hora por los platos");
    await expect(critical).toContainText("Caro para lo que ofrecen");
    await expect(critical).toContainText("Sin responder");
  });
});

test.describe("Mobile", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the dashboard fits a 375 px screen and the menu opens", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);
    await expect(page.getByText("lleva más de 48 h sin responder")).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(page.getByRole("link", { name: /Reseñas/ }).first()).toBeVisible();
  });
});
