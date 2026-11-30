import { test, expect } from "@playwright/test";
import { admin, createOwner } from "./helpers";

// Regression for audit A-02: the original CHECK was
//   model_used = ANY (ARRAY['claude-haiku-4-5', 'claude-opus-4-7', NULL])
// and a non-matching value evaluates to NULL (not false), so it never
// rejected anything. Migration 0002 replaced it with a pattern check.
test.describe("responses.model_used CHECK (A-02)", () => {
  async function insertWithModel(model: string | null) {
    const owner = await createOwner({
      reviews: [{ customer: "Check", rating: 4, daysAgo: 1, text: "Constraint test review text." }],
    });
    const { data: review } = await admin()
      .from("reviews")
      .select("id")
      .eq("business_id", owner.businessId)
      .single();
    return admin().from("responses").insert({ review_id: review!.id, text: "x", model_used: model });
  }

  test("rejects a model id that is not a Claude model", async () => {
    const { error } = await insertWithModel("gpt-4o");
    expect(error?.code).toBe("23514"); // check_violation
  });

  test("accepts a Claude model id and NULL", async () => {
    expect((await insertWithModel("claude-haiku-4-5-20251001")).error).toBeNull();
    expect((await insertWithModel(null)).error).toBeNull();
  });
});
