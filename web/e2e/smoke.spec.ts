import {
  ADMIN_TOKEN,
  AGAINST_REAL_SERVER,
  CS_ONLY,
  ORDER_PICKER,
  REPLY_HEADING,
  READ_ONLY,
  STATIC_ROUTES,
  VERIFIED,
  ask,
  detailRoutes,
  expect,
  horizontalOverflow,
  pickOrder,
  test,
  waitForPage,
} from "./helpers";
import { BRAND, SHOP_NAME } from "../src/lib/brand";

test.describe("ask", () => {
  test("an order question gets a reply drafted with that order's data", async ({ page }) => {
    await page.goto("/");
    await waitForPage(page);
    const orderId = await pickOrder(page);
    const orderCard = page.getByRole("region", { name: orderId });
    await expect(orderCard).toBeVisible();
    await expect(orderCard.getByRole("link", { name: /ดูคำสั่งซื้อทั้งหมด/ })).toBeVisible();

    await ask(page, "ของจะถึงเมื่อไหร่คะ");
    const card = page.getByRole("article");
    await expect(card).toContainText(`${orderId} · ส่งเข้ามาเมื่อ`);
    await expect(card.getByRole("heading", { name: REPLY_HEADING })).toBeVisible();
    await expect(card.getByTestId("customer-reply")).toContainText(/ค่ะ|คะ/);
    if (!AGAINST_REAL_SERVER) {
      // The mock's newest order waits for payment; its reply comes from that order's sections.
      await expect(card.getByText("ตอบได้", { exact: true })).toBeVisible();
      await expect(card.getByTestId("customer-reply")).toContainText(`คำสั่งซื้อ ${orderId} ยังรอชำระเงินอยู่ค่ะ`);
      await expect(card.getByRole("heading", { name: "หลักฐานที่ใช้ตอบ (ให้ CS ตรวจก่อนส่ง)" })).toBeVisible();
      await expect(card.getByText(VERIFIED).first()).toBeVisible();
      await card.getByRole("button", { name: "ดูข้อความต้นฉบับ" }).first().click();
      await expect(card.locator("mark").first()).toBeVisible();
      await expect(card.getByText(`order:${orderId}#payment`)).toBeVisible();
    }
  });

  test("the order card links to the full order page", async ({ page }) => {
    await page.goto("/");
    await waitForPage(page);
    const orderId = await pickOrder(page, 1);
    await page.getByRole("region", { name: orderId }).getByRole("link", { name: /ดูคำสั่งซื้อทั้งหมด/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: orderId })).toBeVisible();
    await expect(page.getByRole("heading", { name: "การจัดส่ง" })).toBeVisible();
    await page.getByRole("link", { name: "ตอบเรื่องคำสั่งซื้อนี้" }).click();
    await expect(page.getByRole("combobox", { name: ORDER_PICKER })).toHaveValue(orderId);
  });

  test("the reply is copied with the chosen ค่ะ/ครับ, and the choice is remembered", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await ask(page, "ซื้อครบเท่าไหร่ส่งฟรีคะ");
    const card = page.getByRole("article");
    const reply = card.getByTestId("customer-reply");
    await expect(reply).toContainText(/ค่ะ|คะ/);

    await card.getByRole("radio", { name: "ครับ" }).click();
    await expect(reply).toContainText("ครับ");
    await expect(reply).not.toContainText("ค่ะ");
    await card.getByRole("button", { name: "คัดลอก", exact: true }).click();
    await expect(card.getByRole("button", { name: "คัดลอกแล้ว" })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(await reply.innerText());

    await page.reload();
    await waitForPage(page);
    await ask(page, "ซื้อครบเท่าไหร่ส่งฟรีคะ");
    await expect(page.getByRole("article").getByRole("radio", { name: "ครับ" })).toHaveAttribute("aria-checked", "true");
  });

  // Regression: the picked value used to be read back from the URL, which react-router updates in a
  // transition, so an Enter right after picking sent a null id while the picker showed the choice.
  test("asking right after picking an order sends that order", async ({ page }) => {
    const bodies: unknown[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/ask") {
        bodies.push(request.postDataJSON());
      }
    });
    await page.goto("/");
    await waitForPage(page);

    // No waiting between the pick and the ask.
    const orderId = await pickOrder(page, 2);
    await ask(page, "ขอเลขพัสดุหน่อยค่ะ");

    const card = page.getByRole("article");
    await expect(card).toBeVisible();
    await expect(card).toContainText(`${orderId} · ส่งเข้ามาเมื่อ`);
    await expect(page.getByRole("combobox", { name: ORDER_PICKER })).toHaveValue(orderId);
    if (AGAINST_REAL_SERVER) {
      // The mock answers in memory, so only a real deployment shows the request on the wire.
      expect(bodies).toEqual([{ order_id: orderId, question: "ขอเลขพัสดุหน่อยค่ะ" }]);
    }
  });

  test("a problem outside the knowledge base gets a holding reply and a CS-only note", async ({ page }) => {
    await page.goto("/");
    await ask(page, "ร้านมีหน้าร้านให้ไปรับของเองไหมคะ");
    const card = page.getByRole("article");
    await expect(card.getByText("ไม่พบข้อมูล", { exact: true })).toBeVisible();
    await expect(card.getByRole("heading", { name: REPLY_HEADING })).toBeVisible();
    await expect(card.getByTestId("customer-reply")).not.toBeEmpty();
    await expect(card.getByRole("button", { name: "คัดลอก", exact: true })).toBeVisible();
    await expect(card.getByText(CS_ONLY)).toBeVisible();
    await expect(card.getByRole("heading", { name: /หลักฐานที่ใช้ตอบ/ })).toHaveCount(0);
  });

  test("personal data is removed and shown as a placeholder chip", async ({ page }) => {
    await page.goto("/");
    await ask(page, "ลูกค้าโทรจาก 089-123-4567 ถามว่าซื้อครบเท่าไหร่ส่งฟรีคะ");
    const card = page.getByRole("article");
    await expect(card.getByText(/ระบบลบข้อมูลส่วนตัว 1 รายการ \(เบอร์โทร\) ออกก่อนประมวลผล/)).toBeVisible();
    await expect(card.getByText("ข้อความที่ระบบใช้ค้นหา (ลบข้อมูลส่วนตัวแล้ว):")).toBeVisible();
    await expect(card.getByText("[เบอร์โทร]", { exact: true })).toBeVisible();

    const history = page.getByRole("region", { name: "เรื่องที่ตอบไปในแท็บนี้" });
    await expect(history.getByText("[เบอร์โทร]", { exact: true })).toBeVisible();
    await expect(history).not.toContainText("089-123-4567");
  });

  test("429 shows the Thai quota message with the Bangkok reset time", async ({ page }) => {
    test.skip(AGAINST_REAL_SERVER, "uses the mock's [429] trigger");
    await page.goto("/");
    await ask(page, "ทดสอบโควตา [429]");
    const alert = page.getByRole("region", { name: "คำตอบ" }).getByRole("alert");
    await expect(alert.getByText("วันนี้คุณถามครบโควตาแล้ว")).toBeVisible();
    await expect(alert).toContainText(/ถามใหม่ได้หลัง 00:00 น\. วันที่ .+ \(เวลาประเทศไทย\)/);
    await expect(page.getByRole("article")).toHaveCount(0);
  });
});

test.describe("admin", () => {
  test("review page is read-only for visitors; a valid token enables the buttons", async ({ page }) => {
    await page.goto("/admin/review");
    await waitForPage(page);
    await expect(page.getByText(READ_ONLY).first()).toBeVisible();

    await page.locator('main a[href^="/admin/review/"]').first().click();
    const approve = page.getByRole("button", { name: "อนุมัติและนำเข้าฐานความรู้" });
    const reject = page.getByRole("button", { name: "ปฏิเสธ" });
    await expect(approve).toBeDisabled();
    await expect(reject).toBeDisabled();
    await expect(page.getByRole("region", { name: "แชทต้นฉบับ (ลบข้อมูลส่วนตัวแล้ว)" })).toBeVisible();

    test.skip(!ADMIN_TOKEN, "set E2E_ADMIN_TOKEN to check the token dialog against a real deployment");
    await page.getByRole("button", { name: "ใส่ token" }).first().click();
    const dialog = page.getByRole("dialog", { name: "ตั้งค่า admin token" });
    await dialog.getByLabel("Admin token").fill("wrong-token");
    await dialog.getByRole("button", { name: "ตรวจและบันทึก" }).click();
    await expect(dialog.getByText("token นี้ไม่ใช่ admin token")).toBeVisible();

    await dialog.getByLabel("Admin token").fill(ADMIN_TOKEN!);
    await dialog.getByRole("button", { name: "ตรวจและบันทึก" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("โหมดผู้ดูแล", { exact: true })).toBeVisible();
    await expect(approve).toBeEnabled();
    await expect(reject).toBeEnabled();
    // Never click approve here: against a real deployment that would change data.
  });

  test("eval page renders the comparison charts, runs table and per-question table", async ({ page }) => {
    await page.goto("/admin/eval");
    await waitForPage(page);
    if (AGAINST_REAL_SERVER && (await page.getByText("ยังไม่มีผลการทดสอบ").isVisible())) {
      test.skip(true, "this deployment has no eval runs yet (run `npm --prefix server run eval`)");
    }
    await expect(page.getByRole("heading", { name: "เปรียบเทียบแต่ละรอบ" })).toBeVisible();
    for (const metric of ["Recall@5", "MRR", "คำตอบถูกต้อง"]) {
      await expect(page.getByRole("region", { name: metric, exact: true })).toBeVisible();
    }
    const runs = page.getByRole("region", { name: "ผลการทดสอบแต่ละรอบ" });
    await expect(runs.locator("tbody tr").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "การลบข้อมูลส่วนตัวจากแชทเก่า" })).toBeVisible();

    await runs.locator("tbody a").first().click();
    await expect(page.getByTestId("eval-row").first()).toBeVisible();
    await page.getByRole("tab", { name: /^ไม่ผ่าน/ }).click();
    await expect(page.getByRole("tab", { name: /^ไม่ผ่าน/ })).toHaveAttribute("aria-selected", "true");
  });

  test("overview, documents and query log render", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "ค่าใช้จ่าย AI เดือนนี้" })).toBeVisible();
    await page.goto("/admin/documents");
    await expect(page.getByRole("region", { name: "รายการเอกสาร" }).locator("tbody tr").first()).toBeVisible();
    await page.goto("/admin/queries");
    await expect(page.getByRole("region", { name: "ประวัติคำถาม" }).locator("tbody tr").first()).toBeVisible();
    // Visitors never see other visitors' question text.
    await expect(page.getByText("ซ่อนไว้ — แสดงเฉพาะผู้ดูแลระบบ").first()).toBeVisible();
    await expect(page.getByText(/คำถามของผู้เยี่ยมชมคนอื่นไม่แสดงต่อสาธารณะ/)).toBeVisible();
  });
});

test("the app is branded as the customer-reply assistant", async ({ page }) => {
  await page.goto("/does-not-exist");
  await waitForPage(page);
  await expect(page).toHaveTitle(`${BRAND} · ${SHOP_NAME} (เดโม)`);
  await expect(page.getByRole("link", { name: new RegExp(BRAND) }).first()).toBeVisible();
  await page.goto("/");
  await waitForPage(page);
  await expect(page).toHaveTitle(`ตอบลูกค้า · ${SHOP_NAME} (เดโม)`);
});

test("about page explains the request flow", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "ระบบนี้ทำงานอย่างไร" })).toBeVisible();
  const flow = page.getByRole("figure", { name: "เส้นทางของหนึ่งข้อความจากลูกค้า: POST /api/ask ทุกขั้นทำที่เซิร์ฟเวอร์" });
  await expect(flow.locator("ol > li")).toHaveCount(9);
  await expect(flow).toContainText("ตรวจโควตาและจองงบ");
  await expect(page.getByRole("figure", { name: "เมื่อ CS เลือก “คำสั่งซื้อ A” ระบบใช้ข้อมูลได้แค่สองกล่องซ้าย" })).toContainText("คำสั่งซื้ออื่นทั้งหมด");
  await expect(page.getByRole("heading", { name: "การลบข้อมูลส่วนตัว วัดผลอย่างไร" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "ข้อความที่ส่งให้ลูกค้าได้ทันที" })).toBeVisible();
});

test("no horizontal scroll at 375px on any route", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 800 });
  const details = await detailRoutes(page);
  // The mock always has a document, a review item and an eval run; a real deployment may not (yet).
  if (!AGAINST_REAL_SERVER) expect(details).toHaveLength(4);
  const routes = [...STATIC_ROUTES, ...details];
  for (const route of routes) {
    await page.goto(route);
    await waitForPage(page);
    expect(await horizontalOverflow(page), `overflow on ${route}`).toBeLessThanOrEqual(0);
  }

  // The Ask page with an answer on screen.
  await page.goto("/");
  await ask(page, "สั่งวันนี้จะได้ของกี่วันคะ");
  await expect(page.getByRole("article")).toBeVisible();
  expect(await horizontalOverflow(page), "overflow on / with an answer").toBeLessThanOrEqual(0);
  await ask(page, "ร้านมีหน้าร้านให้ไปรับของเองไหมคะ");
  await expect(page.getByRole("article").getByText(CS_ONLY)).toBeVisible();
  expect(await horizontalOverflow(page), "overflow on / with a not_found reply").toBeLessThanOrEqual(0);
});
