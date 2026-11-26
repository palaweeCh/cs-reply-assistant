import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../../test/utils";
import { MOCK_ADMIN_TOKEN, createMockApi } from "../../api/mock/mockApi";
import { writeAdminToken } from "../../api/token";

const HIDDEN = "ซ่อนไว้ — แสดงเฉพาะผู้ดูแลระบบ";
const NOTE = /คำถามของผู้เยี่ยมชมคนอื่นไม่แสดงต่อสาธารณะ แม้จะลบข้อมูลส่วนตัวแล้ว/;

function table() {
  return screen.getByRole("region", { name: "ประวัติคำถาม" });
}

describe("Query log page", () => {
  it("hides question text from visitors and explains why", async () => {
    renderApp("/admin/queries", createMockApi({ delayMs: 0, askDelayMs: 0 }));

    expect((await screen.findAllByText(HIDDEN)).length).toBe(20);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(within(table()).queryByText("ของยังไม่ได้เลยค่ะ สั่งไป 5 วันแล้ว")).not.toBeInTheDocument();
  });

  it("shows redacted questions to the admin", async () => {
    writeAdminToken(MOCK_ADMIN_TOKEN);
    renderApp("/admin/queries", createMockApi({ delayMs: 0, askDelayMs: 0 }));

    const region = await screen.findByRole("region", { name: "ประวัติคำถาม" });
    expect((await within(region).findAllByText("ของยังไม่ได้เลยค่ะ สั่งไป 5 วันแล้ว")).length).toBeGreaterThan(0);
    expect(screen.queryByText(HIDDEN)).not.toBeInTheDocument();
    expect(await screen.findByText("โหมดผู้ดูแล")).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("refetches with question text right after the owner saves a token", async () => {
    const { user } = renderApp("/admin/queries", createMockApi({ delayMs: 0, askDelayMs: 0 }));
    await screen.findAllByText(HIDDEN);

    await user.click(screen.getByRole("button", { name: "ใส่ admin token" }));
    const dialog = screen.getByRole("dialog", { name: "ตั้งค่า admin token" });
    await user.type(within(dialog).getByLabelText("Admin token"), MOCK_ADMIN_TOKEN);
    await user.click(within(dialog).getByRole("button", { name: "ตรวจและบันทึก" }));

    expect((await within(table()).findAllByText("ของยังไม่ได้เลยค่ะ สั่งไป 5 วันแล้ว")).length).toBeGreaterThan(0);
    expect(screen.queryByText(HIDDEN)).not.toBeInTheDocument();
  });
});
