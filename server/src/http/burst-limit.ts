import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors.js";
import { visitorHashFrom } from "./visitor.js";

const WINDOW_MS = 60_000;
const MS_PER_SECOND = 1000;
/** Above this many tracked visitors, finished windows are swept before adding another. */
const MAX_TRACKED_VISITORS = 10_000;

interface Window {
  startedAt: number;
  count: number;
}

/**
 * Per-visitor request limit over fixed one-minute windows, in memory (one server instance).
 * Over the limit → 429 RATE_LIMITED with Retry-After until the window ends.
 */
export function burstLimit(options: { perMinute: number; ipHashSalt: string; clock: () => Date }) {
  const windows = new Map<string, Window>();

  function sweepFinishedWindows(now: number): void {
    for (const [visitor, window] of windows) {
      if (now - window.startedAt >= WINDOW_MS) windows.delete(visitor);
    }
  }

  return (req: Request, _res: Response, next: NextFunction): void => {
    const now = options.clock().getTime();
    const visitor = visitorHashFrom(req, options.ipHashSalt);
    let window = windows.get(visitor);
    if (!window || now - window.startedAt >= WINDOW_MS) {
      if (!window && windows.size >= MAX_TRACKED_VISITORS) sweepFinishedWindows(now);
      window = { startedAt: now, count: 0 };
      windows.set(visitor, window);
    }
    window.count += 1;
    if (window.count > options.perMinute) {
      throw new AppError("RATE_LIMITED", "ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่", {
        retryAfterSeconds: Math.max(1, Math.ceil((window.startedAt + WINDOW_MS - now) / MS_PER_SECOND)),
      });
    }
    next();
  };
}
