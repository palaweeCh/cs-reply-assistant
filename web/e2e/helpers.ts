import { test as base, expect, type Page } from "@playwright/test";

export { expect };

/** `page` that fails the test on any uncaught page error or console error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
    });
    await use(page);
    expect(problems, "browser errors").toEqual([]);
  },
});

/** True when the run targets a real deployment (E2E_BASE_URL); mock-only triggers must skip. */
export const AGAINST_REAL_SERVER = Boolean(process.env.E2E_BASE_URL);

/** Admin token for the token-dialog check: the mock's token, or E2E_ADMIN_TOKEN for a real deployment. */
export const ADMIN_TOKEN = AGAINST_REAL_SERVER ? process.env.E2E_ADMIN_TOKEN : "mock-admin-token";

export const VERIFIED = "ตรวจแล้วว่าข้อความนี้อยู่ในเอกสาร";
export const ORDER_PICKER = "คำสั่งซื้อของลูกค้า";
export const REPLY_HEADING = "ข้อความตอบลูกค้า (คัดลอกไปส่งได้เลย)";
export const CS_ONLY = "สำหรับ CS เท่านั้น ไม่ต้องส่งให้ลูกค้า";
export const READ_ONLY = "โหมดดูอย่างเดียว — ต้องใช้ admin token";

export const STATIC_ROUTES = [
  "/",
  "/admin",
  "/admin/documents",
  "/admin/review",
  "/admin/eval",
  "/admin/queries",
  "/about",
  "/does-not-exist",
];

/** Picks the n-th listed order (newest first) and returns its number; works on mock and real data alike. */
export async function pickOrder(page: Page, index = 0): Promise<string> {
  await page.getByRole("combobox", { name: ORDER_PICKER }).click();
  const option = page.getByRole("listbox", { name: "คำสั่งซื้อล่าสุด" }).getByRole("option").nth(index + 1); // 0 = no order
  const id = (await option.locator(".font-mono").first().innerText()).trim();
  await option.click();
  return id;
}

export async function ask(page: Page, question: string) {
  const box = page.getByRole("textbox", { name: "วางหรือพิมพ์ข้อความที่ลูกค้าแจ้งมา" });
  await box.fill(question);
  await box.press("Enter");
}

/** Waits until the page heading is rendered (data loaded or an error/empty state shown). */
export async function waitForPage(page: Page) {
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/** Hrefs of detail pages, found from their list pages so the check also works on real data. */
export async function detailRoutes(page: Page): Promise<string[]> {
  const found: string[] = [];
  await page.goto("/");
  await waitForPage(page);
  found.push(`/orders/${encodeURIComponent(await pickOrder(page))}`);
  for (const [list, selector] of [
    ["/admin/documents", 'main a[href^="/admin/documents/"]'],
    ["/admin/review", 'main a[href^="/admin/review/"]'],
    ["/admin/eval", 'main a[href^="/admin/eval/"]'],
  ] as const) {
    await page.goto(list);
    await waitForPage(page);
    // count() does not wait, so an empty list (a real deployment without eval runs) is skipped at once.
    const link = page.locator(selector).first();
    const href = (await link.count()) > 0 ? await link.getAttribute("href") : null;
    if (href) found.push(href);
  }
  return found;
}

export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
