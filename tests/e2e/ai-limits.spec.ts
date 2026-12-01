import { test, expect } from "@playwright/test";
import { MODELS } from "./env";
import { admin, createOwner, demoBusinessId, login, loginAsDemo, mockRequests } from "./helpers";

test.describe("AI cost controls", () => {
  test("the demo always uses the small model, even for a 1★ review", async ({ page }) => {
    const marker = `Demo E2E ${Date.now()}`;
    await loginAsDemo(page);
    await page.goto("/reviews");
    await page.getByRole("button", { name: "Añadir reseña" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nombre del cliente").fill(marker);
    await dialog.getByRole("radio", { name: "1 ★" }).click();
    await dialog.getByLabel("Texto de la reseña").fill("Servicio pésimo, comida fría y nadie se disculpó. No volveremos.");
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByText("Respuesta generada con éxito")).toBeVisible();

    const db = admin();
    const { data } = await db
      .from("reviews")
      .select("id, responses(model_used)")
      .eq("business_id", await demoBusinessId())
      .eq("customer_name", marker)
      .single();
    const response = Array.isArray(data?.responses) ? data.responses[0] : data?.responses;
    expect(response?.model_used).toBe(MODELS.simple);
    expect((await mockRequests()).some((r) => r.userText.includes("Servicio pésimo") && r.model === MODELS.simple)).toBe(true);

    await db.from("reviews").delete().eq("id", data!.id); // keep the shared demo clean
  });

  test("claim_ai_generation enforces the global daily cap for non-demo accounts only", async () => {
    const owner = await createOwner({ reviews: [] });
    const db = admin();
    const claim = (businessId: string, userId: string, global: number | null) =>
      db.rpc("claim_ai_generation", {
        p_user_id: userId,
        p_business_id: businessId,
        p_demo_daily_limit: 100_000,
        p_user_minute_limit: null,
        p_user_daily_limit: null,
        p_global_daily_limit: global,
      });

    // The first claim records a row, so the non-demo total is now ≥ 1.
    expect((await claim(owner.businessId, owner.userId, null)).data).toBe("ok");
    expect((await claim(owner.businessId, owner.userId, 1)).data).toBe("global_daily_limit");

    // The demo is not counted against, nor limited by, the global cap.
    const demoId = await demoBusinessId();
    const { data: demo } = await db.from("businesses").select("user_id").eq("id", demoId).single();
    expect((await claim(demoId, demo!.user_id, 1)).data).toBe("ok");
  });

  test("the UI explains when the global cap is reached", async ({ page }) => {
    const owner = await createOwner();
    await login(page, owner.email, owner.password);
    await page.goto("/reviews");
    // Reaching the real cap would affect parallel tests, so the API answer is stubbed.
    await page.route("**/api/responses/generate", (route) =>
      route.fulfill({ status: 429, contentType: "application/json", body: '{"error":"limit","code":"global_daily_limit"}' })
    );
    await page.getByTestId("review-row").filter({ hasText: "Elena Gil" }).getByRole("button").click();
    await page.getByTestId("review-panel").getByRole("button", { name: "Generar respuesta" }).click();
    await expect(page.getByText("Ansai ha alcanzado su límite diario de respuestas con IA")).toBeVisible();
  });
});
