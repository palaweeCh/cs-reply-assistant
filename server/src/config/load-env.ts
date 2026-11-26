import { config as loadDotenv } from "dotenv";
import { loadConfig, type AppConfig } from "./env.js";

/** Reads server/.env (if present; real env vars win) and validates the result. CLI and server entry only. */
export function loadConfigFromProcess(): AppConfig {
  loadDotenv({ quiet: true });
  return loadConfig(process.env);
}
