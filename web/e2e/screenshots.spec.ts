import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ask, detailRoutes, pickOrder, waitForPage } from "./helpers";

// `npm run screenshots`: full-page PNGs of every route at 1280px and 375px, light and dark, for review.
const OUT = resolve("screenshots");
mkdirSync(OUT, { recursive: true });

const PAGES: { name: string; path: string; prepare?: (page: Page) => Promise<void> }[] = [
  { name: "ask", path: "/" },
  {
    name: "ask-answer",
    path: "/",
    prepare: async (page) => {
      await pickOrder(page, 2);
      await ask(page, "สวัสดีค่ะ คุณมาลัย นะคะ โทร 089-123-4567 ของจะถึงเมื่อไหร่คะ");
      await expect(page.getByRole("article")).toBeVisible();
      await page.getByRole("button", { name: "ดูข้อความต้นฉบับ" }).first().click();
    },
  },
  {
    name: "ask-not-found",
    path: "/",
    prepare: async (page) => {
      await ask(page, "ร้านมีหน้าร้านให้ไปรับของเองไหมคะ");
      await expect(page.getByRole("article")).toBeVisible();
    },
  },
  { name: "admin-overview", path: "/admin" },
  { name: "admin-documents", path: "/admin/documents" },
  { name: "admin-review", path: "/admin/review" },
  { name: "admin-eval", path: "/admin/eval" },
  { name: "admin-queries", path: "/admin/queries" },
  { name: "about", path: "/about" },
  { name: "not-found", path: "/does-not-exist" },
];

async function capture(page: Page, file: string, width: number) {
  await page.waitForLoadState("networkidle");
  // Grow the viewport to the page height instead of fullPage stitching, so the sticky sidebar renders as it would on a tall screen.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: Math.max(height, 800) });
  await page.waitForTimeout(150);
  await page.screenshot({ path: resolve(OUT, file), animations: "disabled" });
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [1280, 375]) {
    test.describe(`${width}px ${colorScheme}`, () => {
      test.use({ colorScheme, viewport: { width, height: 900 } });

      for (const p of PAGES) {
        test(p.name, async ({ page }) => {
          await page.goto(p.path);
          await waitForPage(page);
          await p.prepare?.(page);
          await capture(page, `${p.name}-${width}-${colorScheme}.png`, width);
        });
      }

      test("detail pages", async ({ page }) => {
        test.setTimeout(60_000);
        const names = ["order", "document", "review-detail", "eval-run"];
        const routes = await detailRoutes(page);
        for (const [i, route] of routes.entries()) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(route);
          await waitForPage(page);
          await capture(page, `${names[i] ?? `detail-${i}`}-${width}-${colorScheme}.png`, width);
        }
      });
    });
  }
}
