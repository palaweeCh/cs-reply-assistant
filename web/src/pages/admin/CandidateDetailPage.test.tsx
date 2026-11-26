import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../../test/utils";
import { MOCK_ADMIN_TOKEN, createMockApi } from "../../api/mock/mockApi";
import { writeAdminToken } from "../../api/token";

const READ_ONLY = "โหมดดูอย่างเดียว — ต้องใช้ admin token";

async function pendingCandidate() {
  const api = createMockApi({ delayMs: 0, askDelayMs: 0 });
  const list = await api.listCandidates({ status: "pending" });
  const candidate = list.items.find((c) => c.chat_id === "chat-0011");
  if (!candidate) throw new Error("fixture chat-0011 missing");
  return { api, candidate };
}

function reviewButtons() {
  return {
    approve: screen.getByRole("button", { name: "อนุมัติและนำเข้าฐานความรู้" }),
    reject: screen.getByRole("button", { name: "ปฏิเสธ" }),
  };
}

describe("Review candidate page", () => {
  it("is read-only for visitors: buttons disabled with a visible note", async () => {
    const { api, candidate } = await pendingCandidate();
    renderApp(`/admin/review/${candidate.id}`, api);

    expect(await screen.findByText("สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม")).toBeInTheDocument();
    expect(screen.getByText(/แชททาง LINE/)).toBeInTheDocument();
    expect(screen.getAllByText(READ_ONLY).length).toBeGreaterThan(0);
    const { approve, reject } = reviewButtons();
    expect(approve).toBeDisabled();
    expect(reject).toBeDisabled();

    // The transcript shows redaction placeholders, never the personal data.
    const transcript = screen.getByRole("region", { name: "แชทต้นฉบับ (ลบข้อมูลส่วนตัวแล้ว)" });
    expect(within(transcript).getByText("[ชื่อ]")).toBeInTheDocument();
    expect(within(transcript).getByText("[ที่อยู่]")).toBeInTheDocument();
    expect(within(transcript).getByText("ระบบลบข้อมูลส่วนตัว 2 รายการ (ชื่อ 1, ที่อยู่ 1) ออกก่อนบันทึกลงฐานข้อมูล")).toBeInTheDocument();
  });

  it("enables approve/reject when a stored token is confirmed by whoami, and approves", async () => {
    writeAdminToken(MOCK_ADMIN_TOKEN);
    const { api, candidate } = await pendingCandidate();
    const { user } = renderApp(`/admin/review/${candidate.id}`, api);

    await screen.findByText("สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม");
    expect(await screen.findByText("โหมดผู้ดูแล")).toBeInTheDocument();
    const { approve, reject } = reviewButtons();
    expect(approve).toBeEnabled();
    expect(reject).toBeEnabled();
    expect(screen.queryByText(READ_ONLY)).not.toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "บันทึกผลการตรวจ (ไม่บังคับ)" }), "ตรงกับนโยบายการคืนสินค้า");
    await user.click(approve);

    expect(await screen.findByText(/^อนุมัติแล้ว เมื่อ/)).toBeInTheDocument();
    expect(screen.getByText("บันทึกผู้ตรวจ: ตรงกับนโยบายการคืนสินค้า")).toBeInTheDocument();
    expect((await api.getCandidate(candidate.id)).status).toBe("approved");
  });

  it("keeps buttons disabled when the stored token is not an admin token", async () => {
    writeAdminToken("not-the-token");
    const { api, candidate } = await pendingCandidate();
    renderApp(`/admin/review/${candidate.id}`, api);

    await screen.findByText("สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม");
    expect(await screen.findAllByText(READ_ONLY)).not.toHaveLength(0);
    expect(reviewButtons().approve).toBeDisabled();
  });

  it("lets the owner paste a token: rejects a wrong one, accepts the admin one", async () => {
    const { api, candidate } = await pendingCandidate();
    const { user } = renderApp(`/admin/review/${candidate.id}`, api);
    await screen.findByText("สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม");

    await user.click(screen.getAllByRole("button", { name: "ใส่ token" })[0]!);
    const dialog = screen.getByRole("dialog", { name: "ตั้งค่า admin token" });
    const input = within(dialog).getByLabelText("Admin token");

    await user.type(input, "guess");
    await user.click(within(dialog).getByRole("button", { name: "ตรวจและบันทึก" }));
    expect(await within(dialog).findByText("token นี้ไม่ใช่ admin token")).toBeInTheDocument();
    expect(window.sessionStorage.getItem("cs.adminToken")).toBeNull();

    await user.clear(input);
    await user.type(input, MOCK_ADMIN_TOKEN);
    await user.click(within(dialog).getByRole("button", { name: "ตรวจและบันทึก" }));

    expect(await screen.findByText("โหมดผู้ดูแล")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reviewButtons().approve).toBeEnabled();
    expect(window.sessionStorage.getItem("cs.adminToken")).toBe(MOCK_ADMIN_TOKEN);
  });
});

describe("Review queue", () => {
  it("filters candidates by chat channel", async () => {
    const { user } = renderApp("/admin/review", createMockApi({ delayMs: 0, askDelayMs: 0 }));
    expect(await screen.findByText("สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม")).toBeInTheDocument();
    expect(screen.getByText("แก้วเก็บความเย็นใส่น้ำร้อนได้ไหม")).toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "ช่องทางแชท" }), "website");
    expect(await screen.findByText("แก้วเก็บความเย็นใส่น้ำร้อนได้ไหม")).toBeInTheDocument();
    expect(screen.queryByText("สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม")).not.toBeInTheDocument();
    expect(screen.getAllByText("แชททางเว็บไซต์").length).toBeGreaterThan(0);
  });
});
