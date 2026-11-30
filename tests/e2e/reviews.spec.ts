import { test, expect, type Page } from "@playwright/test";
import { admin, createOwner, login, type TestOwner } from "./helpers";

async function openReviews(page: Page, owner: TestOwner) {
  await login(page, owner.email, owner.password);
  await page.goto("/reviews");
  await expect(page.getByTestId("review-row")).toHaveCount(5);
}

function row(page: Page, customer: string) {
  return page.getByTestId("review-row").filter({ hasText: customer });
}

async function reviewStatus(owner: TestOwner, customer: string) {
  const { data } = await admin()
    .from("reviews")
    .select("status, responses(status, edited_text, approved_at)")
    .eq("business_id", owner.businessId)
    .eq("customer_name", customer)
    .single();
  const response = Array.isArray(data?.responses) ? data.responses[0] : data?.responses;
  return { status: data?.status, response };
}

test.describe("Reviews", () => {
  test("filters by status, stars and text", async ({ page }) => {
    const owner = await createOwner();
    await openReviews(page, owner);

    await page.getByRole("button", { name: "Pendientes" }).click();
    await expect(page.getByTestId("review-row")).toHaveCount(3);

    await page.getByTestId("stars-filter").selectOption("low");
    await expect(page.getByTestId("review-row")).toHaveCount(1);
    await expect(row(page, "Bruno Díaz")).toBeVisible();

    await page.getByRole("button", { name: "Todas" }).click();
    await page.getByTestId("stars-filter").selectOption("all");
    await page.getByLabel("Buscar").fill("postre");
    await expect(page.getByTestId("review-row")).toHaveCount(1);
    await expect(row(page, "Carla Ruiz")).toBeVisible();

    await page.getByLabel("Buscar").fill("zzz-no-match");
    await expect(page.getByText("No hay reseñas con estos filtros")).toBeVisible();
  });

  test("edits the AI reply in the slide-over", async ({ page }) => {
    const owner = await createOwner();
    await openReviews(page, owner);

    await row(page, "Ana López").getByRole("button").click();
    const panel = page.getByTestId("review-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByText("¡Gracias, Ana! Nos alegra que disfrutaras.")).toBeVisible();

    await panel.getByRole("button", { name: "Editar" }).click();
    await panel.getByRole("textbox").fill("Gracias, Ana. Te esperamos pronto en el Bistro.");
    await panel.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(panel.getByText("Gracias, Ana. Te esperamos pronto en el Bistro.")).toBeVisible();

    await expect
      .poll(async () => (await reviewStatus(owner, "Ana López")).response?.edited_text)
      .toBe("Gracias, Ana. Te esperamos pronto en el Bistro.");
  });

  test("approves a reply", async ({ page }) => {
    const owner = await createOwner();
    await openReviews(page, owner);

    await row(page, "Ana López").getByRole("button").click();
    await page.getByTestId("review-panel").getByRole("button", { name: "Aprobar y publicar" }).click();

    await expect(page.getByTestId("review-panel")).toBeHidden();
    await expect(row(page, "Ana López").getByText("Respondida")).toBeVisible();

    const saved = await reviewStatus(owner, "Ana López");
    expect(saved.status).toBe("approved");
    expect(saved.response?.status).toBe("approved");
    expect(saved.response?.approved_at).toBeTruthy();
  });

  test("rejects a review", async ({ page }) => {
    const owner = await createOwner();
    await openReviews(page, owner);

    await row(page, "Bruno Díaz").getByRole("button").click();
    await page.getByTestId("review-panel").getByRole("button", { name: "Rechazar" }).click();

    await expect(row(page, "Bruno Díaz").getByText("Rechazada")).toBeVisible();
    expect((await reviewStatus(owner, "Bruno Díaz")).status).toBe("rejected");
  });

  test("a failed save is reported instead of shown as success", async ({ page }) => {
    const owner = await createOwner();
    await openReviews(page, owner);

    // Simulate the database rejecting the write (the browser talks to
    // Supabase directly, so the request can be intercepted here).
    await page.route("**/rest/v1/responses**", (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"boom"}' })
        : route.continue()
    );

    await row(page, "Ana López").getByRole("button").click();
    await page.getByTestId("review-panel").getByRole("button", { name: "Aprobar y publicar" }).click();

    await expect(page.getByText("No se ha podido guardar el cambio")).toBeVisible();
    await expect(page.getByTestId("review-panel")).toBeVisible();
    expect((await reviewStatus(owner, "Ana López")).status).toBe("pending");
  });

  test("approve is disabled while a review has no reply", async ({ page }) => {
    const owner = await createOwner();
    await openReviews(page, owner);

    await row(page, "Elena Gil").getByRole("button").click();
    const panel = page.getByTestId("review-panel");
    await expect(panel.getByText("Todavía no hay respuesta para esta reseña.")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Aprobar y publicar" })).toBeDisabled();
  });
});
