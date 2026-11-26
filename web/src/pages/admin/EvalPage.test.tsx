import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../../test/utils";
import { ApiRequestError } from "../../api/errors";
import { createMockApi } from "../../api/mock/mockApi";

describe("Eval page PII report", () => {
  it("shows recall by type and by difficulty", async () => {
    renderApp("/admin/eval", createMockApi({ delayMs: 0, askDelayMs: 0 }));

    const byDifficulty = await screen.findByRole("list", { name: "แยกตามความยาก" });
    const [standard, hard] = within(byDifficulty).getAllByRole("listitem");
    expect(standard).toHaveTextContent("กรณีทั่วไป");
    expect(standard).toHaveTextContent("ลบได้ 163/166 (98.2%)");
    expect(standard).toHaveTextContent("หลุด 3");
    expect(hard).toHaveTextContent("กรณียาก");
    expect(hard).toHaveTextContent("ลบได้ 25/32 (78.1%)");
    expect(hard).toHaveTextContent("หลุด 7");

    const byType = screen.getByRole("list", { name: "แยกตามประเภทข้อมูล" });
    expect(within(byType).getAllByRole("listitem")).toHaveLength(6);
    expect(within(byType).getAllByRole("listitem")[5]).toHaveTextContent("ที่อยู่");
    expect(within(byType).getAllByRole("listitem")[5]).toHaveTextContent("ลบได้ 17/22 (77.3%)");
    expect(screen.getByText("94.9%")).toBeInTheDocument();
  });

  it("shows an empty state before the seed has produced a report", async () => {
    const api = createMockApi({ delayMs: 0, askDelayMs: 0 });
    api.piiReport = async () => {
      throw new ApiRequestError({ status: 404, code: "NOT_FOUND", message: "ยังไม่มีรายงาน กรุณารัน seed ก่อน", retryable: false });
    };
    renderApp("/admin/eval", api);
    expect(await screen.findByText("ยังไม่มีรายงานการลบข้อมูลส่วนตัว")).toBeInTheDocument();
  });
});
