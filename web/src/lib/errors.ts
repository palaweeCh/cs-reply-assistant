import { ApiRequestError } from "../api/errors";
import { formatResetTime, nextBangkokMidnight } from "./format";

export interface ErrorView {
  title: string;
  detail: string;
  tone: "warn" | "bad";
  /** Show a "try again" button: the same request can succeed now. */
  canRetry: boolean;
}

/** Retry-After at or below this is the per-minute burst limit, not a daily cap. */
const BURST_RETRY_MAX_SECONDS = 120;

function resetAt(error: ApiRequestError, now: Date): Date {
  if (error.retryAfterSeconds !== null) return new Date(now.getTime() + error.retryAfterSeconds * 1000);
  return nextBangkokMidnight(now);
}

/** Thai wording for an error from POST /api/ask. */
export function describeAskError(error: unknown, now: Date = new Date()): ErrorView {
  if (!(error instanceof ApiRequestError)) {
    return { title: "เกิดข้อผิดพลาดที่ไม่คาดคิด", detail: "ลองส่งคำถามอีกครั้ง", tone: "bad", canRetry: true };
  }
  switch (error.code) {
    case "RATE_LIMITED":
      // One code covers the per-minute burst limit and the daily caps; a short Retry-After means burst.
      if (error.retryAfterSeconds !== null && error.retryAfterSeconds <= BURST_RETRY_MAX_SECONDS) {
        return {
          title: "ถามถี่เกินไป",
          detail: `รอประมาณ ${error.retryAfterSeconds} วินาที แล้วลองอีกครั้ง`,
          tone: "warn",
          canRetry: true,
        };
      }
      return {
        title: "วันนี้คุณถามครบโควตาแล้ว",
        detail: `ถามใหม่ได้หลัง ${formatResetTime(resetAt(error, now))} ระหว่างนี้ยังเปิดดูคำตอบเดิมในประวัติด้านข้างได้`,
        tone: "warn",
        canRetry: false,
      };
    case "DAILY_CAP_REACHED":
      return {
        title: "เว็บเดโมรับคำถามใหม่ครบสำหรับวันนี้แล้ว",
        detail: `เดโมนี้จำกัดจำนวนคำถามใหม่และงบค่า AI ของทั้งเว็บในแต่ละวัน ถามใหม่ได้หลัง ${formatResetTime(resetAt(error, now))} ระหว่างนี้คำถามที่มีคำตอบเก็บไว้ในแคชแล้วยังตอบได้`,
        tone: "warn",
        canRetry: false,
      };
    case "BUDGET_EXCEEDED":
      return {
        title: "งบค่า AI ของเดือนนี้หมดแล้ว",
        detail:
          "ตอนนี้ระบบตอบได้เฉพาะคำถามที่เคยมีคนถามแล้ว (คำตอบที่เก็บไว้ในแคช) ลองกดคำถามแนะนำ หรือกลับมาใหม่เดือนหน้า",
        tone: "warn",
        canRetry: false,
      };
    case "LLM_UNAVAILABLE":
      return {
        title: "ระบบสร้างคำตอบไม่ตอบสนองชั่วคราว",
        detail: "โมเดลที่ใช้สร้างคำตอบล้มเหลวหรือใช้เวลานานเกินไป คำถามนี้ยังไม่ถูกนับโควตา ลองอีกครั้งได้เลย",
        tone: "bad",
        canRetry: true,
      };
    case "VALIDATION_ERROR":
      return {
        title: "ร่างคำตอบไม่ได้",
        detail: `ข้อความต้องยาว 2–500 ตัวอักษร (${error.message})`,
        tone: "warn",
        canRetry: false,
      };
    case "ORDER_NOT_FOUND":
      return {
        title: "ไม่พบคำสั่งซื้อที่เลือก",
        detail: "เลขคำสั่งซื้อนี้ไม่มีในระบบ กรุณาเลือกคำสั่งซื้อใหม่ หรือเลือก “ไม่ระบุคำสั่งซื้อ”",
        tone: "warn",
        canRetry: false,
      };
    case "NETWORK_ERROR":
      return {
        title: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้",
        detail: "ตรวจสอบอินเทอร์เน็ต แล้วลองอีกครั้ง",
        tone: "bad",
        canRetry: true,
      };
    default:
      return {
        title: "เกิดข้อผิดพลาดในระบบ",
        detail: error.message,
        tone: "bad",
        canRetry: error.retryable,
      };
  }
}

/** Thai wording for errors on read pages and admin actions. */
export function describeError(error: unknown): ErrorView {
  if (!(error instanceof ApiRequestError)) {
    return { title: "เกิดข้อผิดพลาดที่ไม่คาดคิด", detail: "ลองโหลดหน้านี้อีกครั้ง", tone: "bad", canRetry: true };
  }
  switch (error.code) {
    case "NOT_FOUND":
      return { title: "ไม่พบข้อมูลนี้", detail: "รายการนี้อาจถูกลบหรือลิงก์ไม่ถูกต้อง", tone: "warn", canRetry: false };
    case "ORDER_NOT_FOUND":
      return { title: "ไม่พบคำสั่งซื้อนี้", detail: "เลขคำสั่งซื้อในลิงก์ไม่มีในระบบ", tone: "warn", canRetry: false };
    case "VALIDATION_ERROR":
      return { title: "ลิงก์หรือตัวกรองไม่ถูกต้อง", detail: error.message, tone: "warn", canRetry: false };
    case "UNAUTHORIZED":
      return {
        title: "ต้องใช้ admin token",
        detail: "การอนุมัติหรือปฏิเสธต้องใส่ admin token ก่อน",
        tone: "warn",
        canRetry: false,
      };
    case "FORBIDDEN":
      return {
        title: "admin token ไม่ถูกต้อง",
        detail: "token ที่บันทึกไว้ใช้ไม่ได้แล้ว กรุณาใส่ token ใหม่",
        tone: "warn",
        canRetry: false,
      };
    case "INVALID_STATE":
      return {
        title: "รายการนี้ถูกตรวจไปแล้ว",
        detail: "อนุมัติหรือปฏิเสธได้เฉพาะรายการที่รอตรวจ หน้านี้แสดงสถานะล่าสุดแล้ว",
        tone: "warn",
        canRetry: false,
      };
    case "NETWORK_ERROR":
      return { title: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้", detail: "ตรวจสอบอินเทอร์เน็ต แล้วลองอีกครั้ง", tone: "bad", canRetry: true };
    default:
      return { title: "โหลดข้อมูลไม่สำเร็จ", detail: error.message, tone: "bad", canRetry: error.retryable };
  }
}
