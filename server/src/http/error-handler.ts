import type { ApiError } from "@cs/shared";
import type { NextFunction, Request, Response } from "express";
import type { Logger } from "../config/logger.js";
import { AppError, ERROR_SPECS } from "../errors.js";

function sendError(res: Response, error: AppError): void {
  if (error.retryAfterSeconds !== null) res.set("Retry-After", String(error.retryAfterSeconds));
  const body: ApiError = { error: { code: error.code, message: error.message, retryable: error.retryable } };
  res.status(error.status).json(body);
}

/** The `type` values express.json() sets on a client-side body failure. */
const BODY_PARSER_ERROR_TYPES = new Set([
  "entity.parse.failed",
  "entity.too.large",
  "encoding.unsupported",
  "charset.unsupported",
  "request.size.invalid",
]);

function isBodyParserError(error: unknown): error is { type: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    typeof error.type === "string" &&
    BODY_PARSER_ERROR_TYPES.has(error.type)
  );
}

/** Maps every error to the ApiError shape. Unexpected errors are logged and never leak details. */
export function createErrorHandler(logger: Logger) {
  return (error: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (error instanceof AppError) {
      if (error.status >= 500) logger.error({ err: error, cause: error.cause, path: req.path }, "request failed");
      sendError(res, error);
      return;
    }
    if (isBodyParserError(error)) {
      const message =
        error.type === "entity.too.large" ? "ข้อมูลที่ส่งมามีขนาดใหญ่เกินไป" : "รูปแบบข้อมูลไม่ถูกต้อง (ต้องเป็น JSON)";
      sendError(res, new AppError("VALIDATION_ERROR", message));
      return;
    }
    logger.error({ err: error, path: req.path, method: req.method }, "unexpected error");
    sendError(res, new AppError("INTERNAL_ERROR", ERROR_SPECS.INTERNAL_ERROR.message));
  };
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError("NOT_FOUND", "ไม่พบ API นี้"));
}
