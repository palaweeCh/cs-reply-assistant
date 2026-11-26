import type { ErrorCode } from "@cs/shared";

interface ErrorSpec {
  status: number;
  retryable: boolean;
  message: string;
}

/** Status, retryability and default Thai message for every error code (docs/API.md › Errors). */
export const ERROR_SPECS: Record<ErrorCode, ErrorSpec> = {
  VALIDATION_ERROR: { status: 400, retryable: false, message: "ข้อมูลที่ส่งมาไม่ถูกต้อง" },
  UNAUTHORIZED: { status: 401, retryable: false, message: "ต้องเข้าสู่ระบบผู้ดูแลก่อน" },
  FORBIDDEN: { status: 403, retryable: false, message: "ไม่มีสิทธิ์ทำรายการนี้" },
  NOT_FOUND: { status: 404, retryable: false, message: "ไม่พบข้อมูลที่ต้องการ" },
  ORDER_NOT_FOUND: { status: 404, retryable: false, message: "ไม่พบคำสั่งซื้อนี้" },
  RATE_LIMITED: { status: 429, retryable: true, message: "วันนี้คุณถามครบจำนวนแล้ว" },
  DAILY_CAP_REACHED: { status: 429, retryable: true, message: "วันนี้ระบบรับคำถามครบจำนวนแล้ว" },
  BUDGET_EXCEEDED: { status: 429, retryable: true, message: "งบประมาณเดือนนี้หมดแล้ว ตอบได้เฉพาะคำถามที่เคยมีคำตอบ" },
  LLM_UNAVAILABLE: { status: 503, retryable: true, message: "ระบบสร้างคำตอบขัดข้องชั่วคราว กรุณาลองใหม่" },
  INVALID_STATE: { status: 409, retryable: false, message: "สถานะของรายการนี้ไม่อนุญาตให้ทำรายการ" },
  INTERNAL_ERROR: { status: 500, retryable: true, message: "เกิดข้อผิดพลาดภายในระบบ" },
};

/** An expected failure with a stable code; the HTTP error handler turns it into an ApiError body. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly retryAfterSeconds: number | null;

  constructor(code: ErrorCode, message?: string, options: { retryAfterSeconds?: number; cause?: unknown } = {}) {
    super(message ?? ERROR_SPECS[code].message, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }

  get status(): number {
    return ERROR_SPECS[this.code].status;
  }

  get retryable(): boolean {
    return ERROR_SPECS[this.code].retryable;
  }
}
