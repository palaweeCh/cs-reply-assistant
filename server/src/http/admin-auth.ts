import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors.js";

// The auth scheme name is case-insensitive (RFC 9110).
const BEARER_HEADER = /^bearer\s+(\S+)\s*$/i;

function bearerTokenOf(req: Request): string | null {
  return BEARER_HEADER.exec(req.get("authorization") ?? "")?.[1] ?? null;
}

/** Constant-time comparison: both sides are hashed to equal length first. */
function tokensMatch(given: string, expected: string): boolean {
  const givenDigest = createHash("sha256").update(given).digest();
  const expectedDigest = createHash("sha256").update(expected).digest();
  return timingSafeEqual(givenDigest, expectedDigest);
}

/** True when the request carries the admin token. With no ADMIN_TOKEN configured nobody is admin. */
export function isAdmin(req: Request, adminToken: string | null): boolean {
  const token = bearerTokenOf(req);
  return token !== null && adminToken !== null && tokensMatch(token, adminToken);
}

/** Guards admin writes: no Authorization header → 401 UNAUTHORIZED, wrong token → 403 FORBIDDEN. */
export function requireAdmin(adminToken: string | null) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.get("authorization")) throw new AppError("UNAUTHORIZED");
    if (!isAdmin(req, adminToken)) throw new AppError("FORBIDDEN");
    next();
  };
}
