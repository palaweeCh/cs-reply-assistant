import type { ApiError, ErrorCode } from "@cs/shared";

/** Server error codes plus the one failure the browser can see on its own: no response at all. */
export type ClientErrorCode = ErrorCode | "NETWORK_ERROR";

const SERVER_CODES: ReadonlySet<string> = new Set<ErrorCode>([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "ORDER_NOT_FOUND",
  "RATE_LIMITED",
  "DAILY_CAP_REACHED",
  "BUDGET_EXCEEDED",
  "LLM_UNAVAILABLE",
  "INVALID_STATE",
  "INTERNAL_ERROR",
]);

export interface ApiRequestErrorInit {
  status: number;
  code: ClientErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number | null;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly retryable: boolean;
  /** From the `Retry-After` header (429 responses). */
  readonly retryAfterSeconds: number | null;

  constructor(init: ApiRequestErrorInit) {
    super(init.message);
    this.name = "ApiRequestError";
    this.status = init.status;
    this.code = init.code;
    this.retryable = init.retryable;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }
}

export function isApiRequestError(value: unknown): value is ApiRequestError {
  return value instanceof ApiRequestError;
}

export function isApiErrorBody(value: unknown): value is ApiError {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error: unknown }).error;
  if (typeof error !== "object" || error === null) return false;
  const { code, message, retryable } = error as Record<string, unknown>;
  return (
    typeof code === "string" &&
    SERVER_CODES.has(code) &&
    typeof message === "string" &&
    typeof retryable === "boolean"
  );
}

/** `Retry-After` is either delta-seconds or an HTTP date. */
export function parseRetryAfter(header: string | null, now: number = Date.now()): number | null {
  if (header === null || header.trim() === "") return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.round((at - now) / 1000));
}

function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return "VALIDATION_ERROR";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "INVALID_STATE";
    default:
      return "INTERNAL_ERROR";
  }
}

/** Turns a non-2xx response into a typed error. Bodies that are not `ApiError` (e.g. a proxy page) get a code from the status. */
export async function errorFromResponse(res: Response): Promise<ApiRequestError> {
  const retryAfterSeconds = parseRetryAfter(res.headers.get("Retry-After"));
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (isApiErrorBody(body)) {
    return new ApiRequestError({
      status: res.status,
      code: body.error.code,
      message: body.error.message,
      retryable: body.error.retryable,
      retryAfterSeconds,
    });
  }
  return new ApiRequestError({
    status: res.status,
    code: codeForStatus(res.status),
    message: `เซิร์ฟเวอร์ตอบกลับในรูปแบบที่ไม่รู้จัก (HTTP ${res.status})`,
    retryable: res.status >= 500,
    retryAfterSeconds,
  });
}

export function networkError(cause: unknown): ApiRequestError {
  const error = new ApiRequestError({
    status: 0,
    code: "NETWORK_ERROR",
    message: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้",
    retryable: true,
  });
  error.cause = cause;
  return error;
}
