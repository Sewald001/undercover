import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  test("Insights fits both layouts in " + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await page.getByRole("link", { name: "Insights" }).click();
    const totals = page.getByLabel("Portfolio totals");
    await expect(totals.getByRole("listitem")).toHaveCount(4);
    await expect(totals.locator(".count").first()).toHaveCSS(
      "background-color",
      colorScheme === "dark" ? "rgb(17, 31, 54)" : "rgb(255, 255, 255)",
    );
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  });
}
