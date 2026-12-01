import { test, expect } from "@playwright/test";
import { loginAsDemo } from "./helpers";

// Regenerates the README screenshots from the demo account (English UI):
//   SCREENSHOTS=1 npx playwright test --project=screenshots
const OUT = "docs/images";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ansai-locale", "en"));
});

test("landing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("demo-login").first()).toBeVisible();
  await page.waitForTimeout(800); // entrance animations
  await page.screenshot({ path: `${OUT}/landing.png` });
});

test("dashboard, reviews and insights", async ({ page }) => {
  await loginAsDemo(page);
  await expect(page.getByText("has been unanswered for over 48 h")).toBeVisible();
  await page.waitForTimeout(800); // chart animation
  await page.screenshot({ path: `${OUT}/dashboard.png` });

  await page.goto("/reviews");
  await page.getByTestId("review-row").filter({ hasText: "Marco R." }).getByRole("button").click();
  await expect(page.getByTestId("review-panel")).toBeVisible();
  await page.screenshot({ path: `${OUT}/reviews.png` });

  await page.goto("/insights");
  await page.getByRole("button", { name: "90 days" }).click();
  await expect(page.getByTestId("critical-reviews")).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/insights.png`, fullPage: true });
});
