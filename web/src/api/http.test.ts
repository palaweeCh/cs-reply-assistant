import { describe, expect, it, vi } from "vitest";
import { ApiRequestError, parseRetryAfter } from "./errors";
import { createHttpApi } from "./http";

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

function setup(response: Response | Error, token: string | null = null) {
  const fetchImpl = vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response.clone();
  });
  const api = createHttpApi({ fetchImpl, getAdminToken: () => token });
  return { api, fetchImpl };
}

async function caught(promise: Promise<unknown>): Promise<ApiRequestError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiRequestError) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("http client error parsing", () => {
  it("turns an ApiError body into a typed error with code, message, retryable and Retry-After", async () => {
    const { api } = setup(
      jsonResponse(
        429,
        { error: { code: "RATE_LIMITED", message: "วันนี้คุณถามครบ 20 คำถามแล้ว", retryable: true } },
        { "Retry-After": "3600" },
      ),
    );
    const error = await caught(api.ask({ order_id: null, question: "ของถึงเมื่อไหร่คะ" }));
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.status).toBe(429);
    expect(error.message).toBe("วันนี้คุณถามครบ 20 คำถามแล้ว");
    expect(error.retryable).toBe(true);
    expect(error.retryAfterSeconds).toBe(3600);
  });

  it("keeps ORDER_NOT_FOUND distinct from NOT_FOUND", async () => {
    const { api } = setup(jsonResponse(404, { error: { code: "ORDER_NOT_FOUND", message: "ไม่พบคำสั่งซื้อนี้", retryable: false } }));
    const error = await caught(api.getOrder("BT0000-0000"));
    expect(error.code).toBe("ORDER_NOT_FOUND");
    expect(error.retryable).toBe(false);
    expect(error.retryAfterSeconds).toBeNull();
  });

  it("maps a non-ApiError body (e.g. a proxy page) to a code from the status", async () => {
    const { api } = setup(new Response("<html>Bad Gateway</html>", { status: 502 }));
    const error = await caught(api.stats());
    expect(error.code).toBe("INTERNAL_ERROR");
    expect(error.status).toBe(502);
    expect(error.retryable).toBe(true);
    expect(error.message).toBe("เซิร์ฟเวอร์ตอบกลับในรูปแบบที่ไม่รู้จัก (HTTP 502)");
  });

  it("ignores an error body whose code is not in the contract", async () => {
    const { api } = setup(jsonResponse(409, { error: { code: "SOMETHING_NEW", message: "x", retryable: false } }));
    const error = await caught(api.approveCandidate("c1", {}));
    expect(error.code).toBe("INVALID_STATE");
  });

  it("reports a failed fetch as NETWORK_ERROR", async () => {
    const { api } = setup(new TypeError("Failed to fetch"));
    const error = await caught(api.listOrders());
    expect(error.code).toBe("NETWORK_ERROR");
    expect(error.status).toBe(0);
    expect(error.retryable).toBe(true);
  });
});

describe("http client requests", () => {
  it("builds query strings without empty values", async () => {
    const { api, fetchImpl } = setup(jsonResponse(200, { items: [], total: 0, page: 2, page_size: 20 }));
    await api.listDocuments({ order_id: "shared", source_type: "product", q: "", page: 2 });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("/api/admin/documents?order_id=shared&source_type=product&page=2");
  });

  it("omits order_id for general suggested questions and sends it for an order", async () => {
    const { api, fetchImpl } = setup(jsonResponse(200, { order_id: null, questions: [] }));
    await api.suggestedQuestions(null);
    await api.suggestedQuestions("BT2610-0142");
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("/api/suggested-questions");
    expect(fetchImpl.mock.calls[1]?.[0]).toBe("/api/suggested-questions?order_id=BT2610-0142");
  });

  it("reads orders from /api/orders", async () => {
    const { api, fetchImpl } = setup(jsonResponse(200, []));
    await api.listOrders();
    await api.getOrder("BT2610-0142");
    expect(fetchImpl.mock.calls.map((c) => c[0])).toEqual(["/api/orders", "/api/orders/BT2610-0142"]);
  });

  it("sends the stored admin token as a Bearer header on admin calls only", async () => {
    const { api, fetchImpl } = setup(jsonResponse(200, { role: "admin" }), "secret-token");
    await api.whoami();
    await api.listOrders();
    const adminHeaders = fetchImpl.mock.calls[0]?.[1]?.headers as Record<string, string>;
    const publicHeaders = fetchImpl.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(adminHeaders.Authorization).toBe("Bearer secret-token");
    expect(publicHeaders.Authorization).toBeUndefined();
  });

  it("checks a pasted token with whoami before it is stored", async () => {
    const { api, fetchImpl } = setup(jsonResponse(200, { role: "visitor" }), null);
    await api.whoami("pasted");
    expect((fetchImpl.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe("Bearer pasted");
  });

  it("posts JSON and resolves 204 feedback to undefined", async () => {
    const { api, fetchImpl } = setup(new Response(null, { status: 204 }));
    await expect(api.sendFeedback("q 1", { rating: -1, comment: "ผิด" })).resolves.toBeUndefined();
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/ask/q%201/feedback");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ rating: -1, comment: "ผิด" }));
  });
});

describe("parseRetryAfter", () => {
  it("reads delta-seconds and HTTP dates", () => {
    const now = Date.parse("2026-10-27T15:00:00Z");
    expect(parseRetryAfter("120", now)).toBe(120);
    expect(parseRetryAfter("Tue, 27 Oct 2026 17:00:00 GMT", now)).toBe(7200);
    expect(parseRetryAfter(null, now)).toBeNull();
    expect(parseRetryAfter("soon", now)).toBeNull();
  });
});
