import type { Request } from "express";
import { visitorHashOf } from "../usage/visitor.js";

/** The calling visitor's hash. `req.ip` honours the configured `trust proxy` setting. */
export function visitorHashFrom(req: Request, ipHashSalt: string): string {
  return visitorHashOf(ipHashSalt, req.ip ?? req.socket.remoteAddress ?? "unknown");
}
