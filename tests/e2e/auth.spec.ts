import { test, expect } from "@playwright/test";
import { createOwner, login } from "./helpers";

test.describe("Authentication", () => {
  test("a user can log in with valid credentials", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);
    await expect(page.getByText(owner.businessName).first()).toBeVisible();
  });

  test("a wrong password shows a translated error (es)", async ({ page }) => {
    const owner = await createOwner();
    await page.goto("/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Contraseña").fill("not-the-password");
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();

    await expect(page.locator("form").getByRole("alert")).toHaveText("Email o contraseña incorrectos");
    await expect(page).toHaveURL(/\/login/);
  });

  test("a wrong password shows a translated error (en)", async ({ page }) => {
    const owner = await createOwner();
    await page.addInitScript(() => localStorage.setItem("replyo-locale", "en"));
    await page.goto("/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(page.locator("form").getByRole("alert")).toHaveText("Incorrect email or password");
  });

  test("the account menu links to the settings pages", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);

    await page.getByTestId("user-menu").click();
    await page.getByRole("banner").getByRole("button", { name: "Configuración" }).click();
    await expect(page).toHaveURL(/\/settings\/business$/);

    await page.getByTestId("user-menu").click();
    await page.getByRole("banner").getByRole("button", { name: "Perfil" }).click();
    await expect(page).toHaveURL(/\/settings\/account$/);
  });

  test("logout ends the session", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);

    await page.getByTestId("user-menu").click();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login/);

    // The session cookie is gone: private routes redirect again.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?redirect=%2Fdashboard/);
  });
});
