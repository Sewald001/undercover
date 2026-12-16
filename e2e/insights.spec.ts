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

test("waterfall supports keyboard, pointer and an empty portfolio", async ({
  page,
}) => {
  await page.route("**/api/insights", async (route) => {
    await route.fulfill({ json: { claims: [], approval_limit: 1000 } });
  });
  await page.goto("/#/insights");
  const row = page.getByRole("button", { name: /Total claimed/ });
  await row.focus();
  await expect(
    page.getByText("All amounts requested by customers."),
  ).toBeVisible();
  await row.press("Enter");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("No matching claims.")).toBeVisible();
  await page.getByRole("button", { name: /Total paid/ }).click();
  await expect(
    page.getByRole("heading", { name: "Total paid · 0" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(
    page.getByRole("heading", { name: "All claims · 0" }),
  ).toBeVisible();
});

test("keyboard controls adjust cents and reset to the configured threshold", async ({
  page,
}) => {
  await page.route("**/api/insights", async (route) => {
    await route.fulfill({ json: { claims: [], approval_limit: 1250 } });
  });
  await page.goto("/#/insights");
  const slider = page.getByRole("slider");
  await slider.press("ArrowRight");
  await expect(page.getByRole("spinbutton")).toHaveValue("1250.01");
  await slider.press("Home");
  await expect(page.getByRole("spinbutton")).toHaveValue("0");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(slider).toHaveValue("1250");
  await expect(page.getByText("N/A")).toHaveCount(3);
});
