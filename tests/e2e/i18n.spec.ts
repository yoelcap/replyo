import { test, expect } from "@playwright/test";
import { createOwner, login } from "./helpers";

test("the interface language can be switched and is remembered", async ({ page }) => {
  const owner = await createOwner();
  await login(page, owner.email, owner.password);
  await expect(page.getByText("Resumen de tu actividad reciente")).toBeVisible();

  await page.getByTestId("lang-switcher").click();
  await page.getByRole("button", { name: "🇬🇧 EN" }).click();
  await expect(page.getByText("Summary of your recent activity")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.reload();
  await expect(page.getByText("Summary of your recent activity")).toBeVisible();

  await page.getByTestId("lang-switcher").click();
  await page.getByRole("button", { name: "🇳🇱 NL" }).click();
  await expect(page.getByText("Overzicht van uw recente activiteit")).toBeVisible();
});
