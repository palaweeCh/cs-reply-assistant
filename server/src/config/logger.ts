import { pino, type Logger } from "pino";

export type { Logger };

/** JSON logger; auth headers and cookies never reach the log output. */
export function createLogger(level: string): Logger {
  return pino({
    level,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "headers.authorization",
        "headers.cookie",
        "*.apiKey",
        "*.adminToken",
      ],
      censor: "[redacted]",
    },
  });
}
