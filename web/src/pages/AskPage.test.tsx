import type { AskResponse } from "@cs/shared";
import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../../test/utils";
import { ApiRequestError } from "../api/errors";
import { NOT_FOUND_CS_NOTE, NOT_FOUND_REPLY } from "../api/mock/knowledge";
import { createMockApi } from "../api/mock/mockApi";
import { AnswerCard } from "../components/ask/AnswerCard";
import { MemoryRouter } from "react-router";
import { AppProviders, createQueryClient } from "../App";
import { normalizeEntry, type HistoryEntry } from "../state/AskHistory";

const VERIFIED = "ตรวจแล้วว่าข้อความนี้อยู่ในเอกสาร";
const UNVERIFIED = "ยังยืนยันไม่ได้ว่าข้อความที่อ้างอยู่ในเอกสาร";
const ORDER = "คำสั่งซื้อของลูกค้า";
const MESSAGE = "วางหรือพิมพ์ข้อความที่ลูกค้าแจ้งมา";
const HISTORY = "เรื่องที่ตอบไปในแท็บนี้";

function mockApi() {
  return createMockApi({ delayMs: 0, askDelayMs: 0 });
}

async function askQuestion(user: ReturnType<typeof renderApp>["user"], question: string) {
  const box = screen.getByRole("textbox", { name: MESSAGE });
  await user.clear(box);
  // user-event reads "[" and "{" as key names; doubling them types them literally.
  await user.type(box, question.replace(/[[{]/g, "$&$&"));
  await user.keyboard("{Enter}");
}

function answerRegion() {
  return screen.getByRole("region", { name: "คำตอบ" });
}

function reply(card: HTMLElement) {
  return within(card).getByTestId("customer-reply");
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Ask page", () => {
  it("picks an order, shows its card, and drafts a reply from that order's data", async () => {
    const { user } = renderApp("/", mockApi());

    await user.click(screen.getByRole("combobox", { name: ORDER }));
    const option = await screen.findByRole("option", { name: /BT2610-0142/ });
    // Each listed order shows its status chip, date, channel and total.
    expect(option).toHaveTextContent("จัดส่งแล้ว");
    expect(option).toHaveTextContent("26 ต.ค. 2569");
    expect(option).toHaveTextContent("เว็บไซต์");
    expect(option).toHaveTextContent("1,040 บาท");
    await user.click(option);

    expect(screen.getByRole("combobox", { name: ORDER })).toHaveValue("BT2610-0142");
    const orderCard = await screen.findByRole("region", { name: "BT2610-0142" });
    expect(within(orderCard).getByText("จัดส่งแล้ว")).toBeInTheDocument();
    expect(within(orderCard).getByText("1,040 บาท")).toBeInTheDocument();
    // Section titles come from the API ("คำสั่งซื้อ <id> › …"); the card shows only the section name.
    expect(within(orderCard).getByText("รายการสินค้าและยอดเงิน")).toBeInTheDocument();
    expect(within(orderCard).getByText("การจัดส่ง")).toBeInTheDocument();
    expect(within(orderCard).getByText(/กระทะเคลือบเซรามิก ใบเตยคิทเช่น \(28 ซม\.\)/)).toBeInTheDocument();
    expect(within(orderCard).getByText(/เลขพัสดุ: SW204817395TH/)).toBeInTheDocument();
    expect(within(orderCard).getByRole("link", { name: /ดูคำสั่งซื้อทั้งหมด/ })).toHaveAttribute("href", "/orders/BT2610-0142");

    await askQuestion(user, "ของจะถึงเมื่อไหร่คะ");

    const card = await screen.findByRole("article");
    expect(within(card).getByText("ตอบได้")).toBeInTheDocument();
    expect(reply(card)).toHaveTextContent(
      "คำสั่งซื้อ BT2610-0142 ส่งพัสดุแล้วเมื่อ 27 ต.ค. 2569 เวลา 10:05 น. ผ่านส่งไวเอ็กซ์เพรส เลขพัสดุ SW204817395TH ค่ะ",
    );
    expect(within(card).queryByText("สำหรับ CS เท่านั้น ไม่ต้องส่งให้ลูกค้า")).not.toBeInTheDocument();

    expect(within(card).getByRole("heading", { name: "หลักฐานที่ใช้ตอบ (ให้ CS ตรวจก่อนส่ง)" })).toBeInTheDocument();
    expect(within(card).getByText("ตรวจข้อความที่อ้างแล้ว 2 จาก 2 แหล่ง")).toBeInTheDocument();
    expect(within(card).getByText("คำสั่งซื้อ BT2610-0142 › การจัดส่ง")).toBeInTheDocument();
    expect(within(card).getByText("นโยบายร้าน › การจัดส่ง › ติดตามพัสดุ")).toBeInTheDocument();
    expect(within(card).getByText("ข้อมูลคำสั่งซื้อ")).toBeInTheDocument();
    expect(within(card).getAllByText(VERIFIED)).toHaveLength(2);

    await user.click(within(card).getAllByRole("button", { name: "ดูข้อความต้นฉบับ" })[0]!);
    expect(card.querySelector("mark")).toHaveTextContent("เลขพัสดุ: SW204817395TH");
    expect(within(card).getByText("order:BT2610-0142#shipping")).toBeVisible();
    expect(within(card).getByText(/เหลือ 17\/20 คำถามวันนี้/)).toBeInTheDocument();
  });

  it("finds an order by a typed or pasted number, in any case and spacing", async () => {
    const { user } = renderApp("/", mockApi());
    const combobox = screen.getByRole("combobox", { name: ORDER });
    await screen.findByRole("option", { name: /BT2610-0142/, hidden: true });

    await user.click(combobox);
    await user.keyboard("bt2610 0187");
    const listbox = screen.getByRole("listbox", { name: "คำสั่งซื้อล่าสุด" });
    expect(within(listbox).getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{Enter}");
    expect(combobox).toHaveValue("BT2610-0187");

    await user.click(combobox);
    await user.keyboard("BT9999-0000");
    expect(within(listbox).queryAllByRole("option")).toHaveLength(0);
    expect(within(listbox).getByText(/ไม่พบคำสั่งซื้อ “BT9999-0000”/)).toBeInTheDocument();
  });

  it("copies the reply with the chosen particle and confirms it", async () => {
    const { user } = renderApp("/", mockApi());
    await askQuestion(user, "ซื้อครบเท่าไหร่ส่งฟรีคะ");
    const card = await screen.findByRole("article");

    await user.click(within(card).getByRole("button", { name: "คัดลอก" }));
    expect(await navigator.clipboard.readText()).toBe(
      "ส่งแบบธรรมดาด้วยส่งไวเอ็กซ์เพรส 45 บาทต่อคำสั่งซื้อค่ะ คำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดสินค้าหลังหักส่วนลดตั้งแต่ 699 บาทส่งแบบธรรมดาฟรี และสมาชิกระดับ Silver และ Gold ส่งแบบธรรมดาฟรีทุกคำสั่งซื้อค่ะ ส่วนพื้นที่ห่างไกลมีค่าส่งเพิ่ม 50 บาทค่ะ",
    );
    expect(within(card).getByRole("button", { name: "คัดลอกแล้ว" })).toBeInTheDocument();
    expect(within(card).getByText("คัดลอกข้อความตอบลูกค้าแล้ว")).toBeInTheDocument();

    // ครับ changes both the shown and the copied text.
    await user.click(within(card).getByRole("radio", { name: "ครับ" }));
    expect(reply(card)).toHaveTextContent(
      "ส่งแบบธรรมดาด้วยส่งไวเอ็กซ์เพรส 45 บาทต่อคำสั่งซื้อครับ คำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดสินค้าหลังหักส่วนลดตั้งแต่ 699 บาทส่งแบบธรรมดาฟรี และสมาชิกระดับ Silver และ Gold ส่งแบบธรรมดาฟรีทุกคำสั่งซื้อครับ ส่วนพื้นที่ห่างไกลมีค่าส่งเพิ่ม 50 บาทครับ",
    );
    await user.click(within(card).getByRole("button", { name: /^คัดลอก/ }));
    expect(await navigator.clipboard.readText()).toContain("ค่าส่งเพิ่ม 50 บาทครับ");
  });

  it("remembers the ค่ะ/ครับ choice across visits", async () => {
    const first = renderApp("/", mockApi());
    await askQuestion(first.user, "ซื้อครบเท่าไหร่ส่งฟรีคะ");
    await first.user.click(within(await screen.findByRole("article")).getByRole("radio", { name: "ครับ" }));
    expect(window.localStorage.getItem("cs.replyPoliteness")).toBe("krab");
    first.unmount();

    const second = renderApp("/", mockApi());
    await askQuestion(second.user, "ซื้อครบเท่าไหร่ส่งฟรีคะ");
    const card = await screen.findByRole("article");
    expect(within(card).getByRole("radio", { name: "ครับ" })).toHaveAttribute("aria-checked", "true");
    expect(reply(card)).toHaveTextContent("ค่าส่งเพิ่ม 50 บาทครับ");
  });

  it("sends the order the picker shows when Enter follows the pick immediately", async () => {
    const api = mockApi();
    const ask = vi.spyOn(api, "ask");
    const { user } = renderApp("/", api);

    // Keyboard only: type part of the number, pick with Enter, jump to the message box and send at once.
    const combobox = screen.getByRole("combobox", { name: ORDER });
    await user.click(combobox);
    await user.keyboard("0187{Enter}");
    await user.click(screen.getByRole("textbox", { name: MESSAGE }));
    await user.keyboard("ต้องชำระภายในเมื่อไหร่คะ{Enter}");

    expect(ask).toHaveBeenCalledWith({ order_id: "BT2610-0187", question: "ต้องชำระภายในเมื่อไหร่คะ" });
    expect(combobox).toHaveValue("BT2610-0187");
    const card = await screen.findByRole("article");
    expect(card).toHaveTextContent("BT2610-0187 · ส่งเข้ามาเมื่อ");
    expect(reply(card)).toHaveTextContent("คำสั่งซื้อ BT2610-0187 ยังรอชำระเงินอยู่ค่ะ รบกวนชำระภายใน 29 ต.ค. 2569 เวลา 10:15 น.");
  });

  it("takes the order from a shared link and resets it when navigating to a plain /", async () => {
    const api = mockApi();
    const ask = vi.spyOn(api, "ask");
    const { user } = renderApp("/?order=BT2610-0118", api);

    const combobox = screen.getByRole("combobox", { name: ORDER });
    await waitFor(() => expect(combobox).toHaveValue("BT2610-0118"));
    await askQuestion(user, "คืนสินค้าได้ถึงวันไหนคะ");
    expect(ask).toHaveBeenLastCalledWith({ order_id: "BT2610-0118", question: "คืนสินค้าได้ถึงวันไหนคะ" });
    expect(reply(await screen.findByRole("article"))).toHaveTextContent("จึงขอคืนสินค้าเพราะเปลี่ยนใจได้ถึง 2 พ.ย. 2569 ค่ะ");

    // A link to "/" (sidebar) is an outside navigation: the picker follows the URL back to no order.
    await user.click(screen.getAllByRole("link", { name: "ตอบลูกค้า" })[0]!);
    await waitFor(() => expect(combobox).toHaveValue("ไม่ระบุคำสั่งซื้อ"));
    await askQuestion(user, "คืนสินค้าได้ถึงวันไหนคะ");
    expect(ask).toHaveBeenLastCalledWith({ order_id: null, question: "คืนสินค้าได้ถึงวันไหนคะ" });
  });

  it("shows an order's own suggestions when the server sends them", async () => {
    const api = mockApi();
    vi.spyOn(api, "suggestedQuestions").mockImplementation(async (orderId) => ({
      order_id: orderId,
      questions: orderId === "BT2610-0187" ? ["จ่ายเงินไปแล้ว ทำไมสถานะยังขึ้นรอชำระเงินคะ"] : [],
    }));
    const { user } = renderApp("/?order=BT2610-0187", api);
    await user.click(await screen.findByRole("button", { name: "จ่ายเงินไปแล้ว ทำไมสถานะยังขึ้นรอชำระเงินคะ" }));
    const card = await screen.findByRole("article");
    expect(reply(card)).toHaveTextContent("คำสั่งซื้อ BT2610-0187 ยังรอชำระเงินอยู่ค่ะ");
    expect(within(card).getByText("คำสั่งซื้อ BT2610-0187 › การชำระเงิน")).toBeInTheDocument();
  });

  it("shows no suggestion block for an order without its own list", async () => {
    renderApp("/?order=BT2610-0142", mockApi());
    expect(await screen.findByRole("region", { name: "BT2610-0142" })).toBeInTheDocument();
    expect(screen.queryByText("ตัวอย่างข้อความจากลูกค้า (กดแล้วร่างคำตอบทันที)")).not.toBeInTheDocument();
  });

  it("flags a citation the server could not verify", async () => {
    const { user } = renderApp("/", mockApi());
    await askQuestion(user, "เสื้อไซซ์ M รอบอกกี่นิ้วคะ");

    const card = await screen.findByRole("article");
    expect(within(card).getByText(VERIFIED)).toBeInTheDocument();
    expect(within(card).getByText(UNVERIFIED)).toBeInTheDocument();
  });

  it("not_found: a copyable holding reply plus a CS-only note", async () => {
    const { user } = renderApp("/", mockApi());
    await askQuestion(user, "ร้านมีหน้าร้านให้ไปรับของเองไหมคะ");

    const card = await screen.findByRole("article");
    expect(within(card).getByText("ไม่พบข้อมูล")).toBeInTheDocument();
    expect(reply(card)).toHaveTextContent(NOT_FOUND_REPLY);
    expect(within(card).getByRole("button", { name: "คัดลอก" })).toBeInTheDocument();

    const note = within(card).getByText("สำหรับ CS เท่านั้น ไม่ต้องส่งให้ลูกค้า").parentElement!;
    expect(note).toHaveTextContent(NOT_FOUND_CS_NOTE);
    // Internal routing is in the CS note, never in the text sent to the customer.
    expect(reply(card)).not.toHaveTextContent("@baitoey.example");
    expect(within(card).queryByRole("heading", { name: /หลักฐานที่ใช้ตอบ/ })).not.toBeInTheDocument();

    await user.click(within(card).getByRole("radio", { name: "ครับ" }));
    expect(reply(card)).toHaveTextContent("ขออภัยที่ยังให้คำตอบไม่ได้ทันทีนะครับ");
  });

  it("tells the user when personal data, including an address, was removed", async () => {
    const { user } = renderApp("/", mockApi());
    await askQuestion(user, "ลูกค้าโทรจาก 089-123-4567 ถามว่าซื้อครบเท่าไหร่ส่งฟรีคะ");

    const card = await screen.findByRole("article");
    expect(within(card).getByText(/ระบบลบข้อมูลส่วนตัว 1 รายการ \(เบอร์โทร\) ออกก่อนประมวลผล/)).toBeInTheDocument();
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent("ลูกค้าโทรจาก 089-123-4567 ถามว่าซื้อครบเท่าไหร่ส่งฟรีคะ");
    expect(within(card).getByText(/ข้อความที่ระบบใช้ค้นหา \(ลบข้อมูลส่วนตัวแล้ว\):/).parentElement).toHaveTextContent(
      "ข้อความที่ระบบใช้ค้นหา (ลบข้อมูลส่วนตัวแล้ว): ลูกค้าโทรจาก [เบอร์โทร] ถามว่าซื้อครบเท่าไหร่ส่งฟรีคะ",
    );
    const history = screen.getByRole("region", { name: HISTORY });
    expect(history).toHaveTextContent("[เบอร์โทร]");
    expect(history).not.toHaveTextContent("089-123-4567");

    await askQuestion(user, "ส่งไปที่ 99/1 ซอยตัวอย่าง, ซื้อครบเท่าไหร่ส่งฟรีคะ");
    await waitFor(() =>
      expect(within(screen.getByRole("article")).getByText(/ระบบลบข้อมูลส่วนตัว 1 รายการ \(ที่อยู่\) ออกก่อนประมวลผล/)).toBeInTheDocument(),
    );
    expect(screen.getByRole("article")).toHaveTextContent("[ที่อยู่]");
  });

  it("shows the RATE_LIMITED message with the reset time in Bangkok", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-27T15:30:00Z")); // 22:30 in Bangkok
    const { user } = renderApp("/", mockApi());
    await askQuestion(user, "ทดสอบโควตา [429]");

    const alert = await within(answerRegion()).findByRole("alert");
    expect(within(alert).getByText("วันนี้คุณถามครบโควตาแล้ว")).toBeInTheDocument();
    expect(alert).toHaveTextContent("ถามใหม่ได้หลัง 00:00 น. วันที่ 28 ต.ค. 2569 (เวลาประเทศไทย)");
    expect(within(alert).queryByRole("button", { name: "ลองอีกครั้ง" })).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("offers a retry when the answer model is unavailable", async () => {
    const api = mockApi();
    const realAsk = api.ask;
    let calls = 0;
    api.ask = async (body) => {
      calls++;
      if (calls === 1) {
        throw new ApiRequestError({ status: 503, code: "LLM_UNAVAILABLE", message: "timeout", retryable: true });
      }
      return realAsk(body);
    };
    const { user } = renderApp("/", api);
    await askQuestion(user, "ซื้อครบเท่าไหร่ส่งฟรีคะ");

    const alert = await within(answerRegion()).findByRole("alert");
    expect(within(alert).getByText("ระบบสร้างคำตอบไม่ตอบสนองชั่วคราว")).toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "ลองอีกครั้ง" }));

    expect(await screen.findByRole("article")).toHaveTextContent("ซื้อครบเท่าไหร่ส่งฟรีคะ");
    expect(calls).toBe(2);
  });

  it("shows ORDER_NOT_FOUND in Thai and offers to clear the order", async () => {
    const api = mockApi();
    api.ask = async () => {
      throw new ApiRequestError({ status: 404, code: "ORDER_NOT_FOUND", message: "ไม่พบคำสั่งซื้อนี้", retryable: false });
    };
    const { user } = renderApp("/?order=BT2610-0142", api);
    await askQuestion(user, "ของจะถึงเมื่อไหร่คะ");

    const alert = await within(answerRegion()).findByRole("alert");
    expect(within(alert).getByText("ไม่พบคำสั่งซื้อที่เลือก")).toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "ล้างการเลือกคำสั่งซื้อ" }));
    expect(screen.getByRole("combobox", { name: ORDER })).toHaveValue("ไม่ระบุคำสั่งซื้อ");
  });

  it("validates length, sends on Enter and keeps Shift+Enter for new lines", async () => {
    const api = mockApi();
    const ask = vi.spyOn(api, "ask");
    const { user } = renderApp("/", api);
    const box = screen.getByRole("textbox", { name: MESSAGE });
    expect(box).toHaveAttribute("placeholder", "เช่น สั่งไปตั้งแต่วันจันทร์ ยังไม่ได้ของเลยค่ะ");

    await user.type(box, "ก{Enter}");
    expect(ask).not.toHaveBeenCalled();
    expect(screen.getByText("พิมพ์ข้อความอย่างน้อย 2 ตัวอักษร")).toBeInTheDocument();

    await user.type(box, "{Shift>}{Enter}{/Shift}ข");
    expect(box).toHaveValue("ก\nข");
    expect(ask).not.toHaveBeenCalled();
    expect(screen.getByText("3/500")).toBeInTheDocument();
  });

  it("drafts a suggested customer message in one click and keeps a history that does not re-ask", async () => {
    const api = mockApi();
    const ask = vi.spyOn(api, "ask");
    const { user } = renderApp("/", api);

    // The general suggestions are data/suggested-questions.json, word for word.
    await user.click(await screen.findByRole("button", { name: "อยู่เกาะสมุย ส่งได้ไหม ค่าส่งเท่าไหร่คะ" }));
    expect(await screen.findByRole("article")).toHaveTextContent("มีค่าส่งเพิ่ม 50 บาทต่อคำสั่งซื้อ");

    await askQuestion(user, "คืนสินค้าได้ภายในกี่วันคะ");
    await waitFor(() => expect(screen.getByRole("article")).toHaveTextContent('ได้ภายใน 7 วันนับจากวันที่สถานะคำสั่งซื้อเป็น "จัดส่งสำเร็จ"'));
    expect(ask).toHaveBeenCalledTimes(2);

    const history = screen.getByRole("region", { name: HISTORY });
    await user.click(within(history).getByRole("button", { name: /อยู่เกาะสมุย ส่งได้ไหม/ }));
    expect(screen.getByRole("article")).toHaveTextContent("มีค่าส่งเพิ่ม 50 บาทต่อคำสั่งซื้อ");
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

describe("history entries recorded before cs_note existed", () => {
  const legacy = (status: AskResponse["status"]): HistoryEntry => {
    const response = {
      id: `legacy-${status}`,
      question: "พนักงานยื่นลาไปแล้วอยากยกเลิก ทำได้ไหมคะ",
      status,
      answer: status === "answered" ? "ยกเลิกเองได้ก่อนถึงวันลาค่ะ" : "ขออภัยที่ให้รอนะคะ",
      sources: [],
      redactions: [],
      cached: false,
      model: "extractive",
      latency_ms: 10,
      quota: { remaining_today: 1, limit_today: 20, resets_at: "2026-10-28T17:00:00Z" },
    } as unknown as AskResponse; // no cs_note: the old shape
    return {
      response,
      typedQuestion: response.question,
      orderId: null,
      askedAt: "2026-10-28T03:00:00Z",
      rating: null,
    };
  };

  it("reads a missing cs_note as null", () => {
    expect(normalizeEntry(legacy("answered")).response.cs_note).toBeNull();
  });

  it("renders old answered and not_found entries without crashing", () => {
    for (const status of ["answered", "not_found"] as const) {
      const { unmount } = render(
        <MemoryRouter>
          <AppProviders api={mockApi()} queryClient={createQueryClient()}>
            <AnswerCard entry={legacy(status)} onRated={() => {}} />
          </AppProviders>
        </MemoryRouter>,
      );
      expect(screen.getByTestId("customer-reply")).toBeInTheDocument();
      if (status === "not_found") {
        expect(screen.getByText("สำหรับ CS เท่านั้น ไม่ต้องส่งให้ลูกค้า")).toBeInTheDocument();
        expect(screen.getByText(/ควรส่งต่อให้ทีมที่ดูแลเรื่องนั้นโดยตรง/)).toBeInTheDocument();
      }
      unmount();
    }
  });
});
