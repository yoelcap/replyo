import { test, expect, type Page } from "@playwright/test";
import { MODELS } from "./env";
import { admin, createOwner, exhaustDailyQuota, login, mockRequests, type TestOwner } from "./helpers";

// The app calls Anthropic from the server, so the browser cannot intercept
// it. Instead the E2E server points ANTHROPIC_BASE_URL at a local mock
// (tests/e2e/mock-anthropic.mjs): no network, no credits.

async function responseFor(owner: TestOwner, customer: string) {
  const { data } = await admin()
    .from("reviews")
    .select("id, responses(text, status, model_used)")
    .eq("business_id", owner.businessId)
    .eq("customer_name", customer)
    .single();
  const r = Array.isArray(data?.responses) ? data.responses[0] : data?.responses;
  return r ?? null;
}

async function openAddModal(page: Page, owner: TestOwner) {
  await login(page, owner.email, owner.password);
  await page.goto("/reviews");
  await page.getByRole("button", { name: "Añadir reseña" }).first().click();
  return page.getByRole("dialog");
}

test.describe("Manual reviews and AI replies", () => {
  test("validates the add-review form", async ({ page }) => {
    const owner = await createOwner({ reviews: [] });
    const dialog = await openAddModal(page, owner);

    await dialog.getByLabel("Texto de la reseña").fill("corto");
    await dialog.getByRole("button", { name: "Guardar" }).click();

    await expect(dialog.getByText("El nombre es obligatorio")).toBeVisible();
    await expect(dialog.getByText("El texto debe tener al menos 10 caracteres")).toBeVisible();
    await expect(dialog).toBeVisible();

    const { count } = await admin()
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("business_id", owner.businessId);
    expect(count).toBe(0);
  });

  test("adds a 1★ review and generates the reply with the complex model", async ({ page }) => {
    const owner = await createOwner({ reviews: [] });
    const dialog = await openAddModal(page, owner);

    await dialog.getByLabel("Nombre del cliente").fill("Iris Mock");
    await dialog.getByRole("radio", { name: "1 ★" }).click();
    await dialog.getByLabel("Texto de la reseña").fill("La sopa llegó fría y tardaron cuarenta minutos en traerla.");
    await dialog.getByRole("button", { name: "Guardar" }).click();

    await expect(page.getByText("Respuesta generada con éxito")).toBeVisible();
    const row = page.getByTestId("review-row").filter({ hasText: "Iris Mock" });
    await expect(row).toBeVisible();

    const saved = await responseFor(owner, "Iris Mock");
    expect(saved?.status).toBe("generated");
    expect(saved?.model_used).toBe(MODELS.complex);
    expect(saved?.text).toContain("mock de E2E");

    const requests = await mockRequests();
    expect(requests.some((r) => r.model === MODELS.complex && r.userText.includes("La sopa llegó fría"))).toBe(true);
  });

  test("generates a missing reply from the slide-over with the simple model", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);
    await page.goto("/reviews");

    await page.getByTestId("review-row").filter({ hasText: "Elena Gil" }).getByRole("button").click();
    const panel = page.getByTestId("review-panel");
    await panel.getByRole("button", { name: "Generar respuesta" }).click();

    await expect(panel.getByText("Respuesta de prueba generada por el mock de E2E.", { exact: false })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Aprobar y publicar" })).toBeEnabled();
    expect((await responseFor(owner, "Elena Gil"))?.model_used).toBe(MODELS.simple);
  });

  test("shows the limit message when the daily AI quota is used up (429)", async ({ page }) => {
    const owner = await createOwner();
    await exhaustDailyQuota(owner);
    await login(page, owner.email, owner.password);
    await page.goto("/reviews");

    await page.getByTestId("review-row").filter({ hasText: "Elena Gil" }).getByRole("button").click();
    const panel = page.getByTestId("review-panel");

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/responses/generate")),
      panel.getByRole("button", { name: "Generar respuesta" }).click(),
    ]);
    expect(response.status()).toBe(429);
    expect((await response.json()).code).toBe("user_daily_limit");

    await expect(page.getByText("Has alcanzado el límite de generaciones con IA")).toBeVisible();
    // Nothing was generated or stored, and the panel is usable again.
    expect(await responseFor(owner, "Elena Gil")).toBeNull();
    await expect(panel.getByRole("button", { name: "Generar respuesta" })).toBeVisible();
  });
});
