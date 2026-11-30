import { test, expect } from "@playwright/test";
import { DEMO, admin, demoBusinessId, loginAsDemo, userClient } from "./helpers";

test.describe("Demo account is read-only for settings", () => {
  test("the UI locks business, tone and account settings", async ({ page }) => {
    await loginAsDemo(page);

    for (const path of ["/settings/business", "/settings/tone", "/settings/account"]) {
      await page.goto(path);
      await expect(page.getByTestId("demo-readonly")).toBeVisible();
      // Every editable control is inside a disabled <fieldset>.
      const editable = page.locator("main input:not([type=hidden]), main textarea, main select");
      await expect(editable.first()).toBeVisible();
      for (const control of await editable.all()) {
        await expect(control).toBeDisabled();
      }
    }
  });

  test("RLS rejects the same changes made directly through the API", async () => {
    // Bypass the UI entirely: sign in as the demo user with the public anon
    // key, exactly what a visitor could do from the browser console.
    const demo = await userClient(DEMO.email, DEMO.password);
    const businessId = await demoBusinessId();
    const { data: { user } } = await demo.auth.getUser();

    const renamed = await demo.from("businesses").update({ name: "Hacked" }).eq("id", businessId).select();
    const tone = await demo.from("tone_configs").update({ signature: "Hacked" }).eq("business_id", businessId).select();
    const profile = await demo.from("profiles").update({ full_name: "Hacked" }).eq("id", user!.id).select();
    const demoFlag = await demo.from("businesses").update({ is_demo: false }).eq("id", businessId).select();

    // Either an error or zero affected rows: RLS filters the row out.
    for (const result of [renamed, tone, profile]) {
      expect(result.error !== null || (result.data ?? []).length === 0).toBe(true);
    }
    // is_demo has no column-level UPDATE grant at all.
    expect(demoFlag.error).not.toBeNull();

    const db = admin();
    const { data: business } = await db.from("businesses").select("name, is_demo").eq("id", businessId).single();
    const { data: toneRow } = await db.from("tone_configs").select("signature").eq("business_id", businessId).single();
    const { data: profileRow } = await db.from("profiles").select("full_name").eq("id", user!.id).single();
    expect(business).toEqual({ name: "Taberna El Faro", is_demo: true });
    expect(toneRow?.signature).toBe("Taberna El Faro");
    expect(profileRow?.full_name).toBe("Demo");
  });
});
