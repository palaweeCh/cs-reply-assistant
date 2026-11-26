import path from "node:path";
import { z } from "zod";
import type { SearchMode } from "@cs/shared";
import { EMBEDDER_NAMES, type EmbedderName } from "../embeddings/embedder.js";
import { emptyToUndefined } from "../text-input.js";

const SEARCH_MODES = ["hybrid", "vector", "keyword"] as const satisfies readonly SearchMode[];
const LLM_PROVIDERS = ["anthropic", "extractive"] as const;
const MIN_SECRET_LENGTH = 16;

export type LlmProvider = (typeof LLM_PROVIDERS)[number];
export type TrustProxySetting = boolean | number | string;

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  databaseUrl: string;
  port: number;
  logLevel: string;
  anthropicApiKey: string | null;
  llmProvider: LlmProvider;
  embedder: EmbedderName;
  embeddersToIndex: EmbedderName[];
  searchMode: SearchMode;
  retrievalTopK: number;
  modelCacheDir: string;
  dataDir: string;
  adminToken: string | null;
  ipHashSalt: string;
  trustProxy: TrustProxySetting;
  corsOrigin: string | null;
  askLimitPerVisitorPerDay: number;
  askCachedLimitPerVisitorPerDay: number;
  askLimitSitePerDay: number;
  monthlyBudgetUsd: number;
  burstLimitPerMinute: number;
  askBurstLimitPerMinute: number;
}

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
const embedderName = z.enum(EMBEDDER_NAMES);

const EnvSchema = z.object({
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(["development", "test", "production"]).default("development")),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(4000)),
  LOG_LEVEL: z.preprocess(emptyToUndefined, z.string().default("info")),
  ANTHROPIC_API_KEY: optionalString,
  LLM_PROVIDER: z.preprocess(emptyToUndefined, z.enum(LLM_PROVIDERS).optional()),
  EMBEDDER: z.preprocess(emptyToUndefined, embedderName.default("bge-m3")),
  EMBEDDERS_TO_INDEX: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .default("e5-small,bge-m3")
      .transform((value) => value.split(",").map((name) => name.trim()).filter(Boolean))
      .pipe(z.array(embedderName).min(1)),
  ),
  SEARCH_MODE: z.preprocess(emptyToUndefined, z.enum(SEARCH_MODES).default("hybrid")),
  RETRIEVAL_TOP_K: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).default(8)),
  MODEL_CACHE_DIR: z.preprocess(emptyToUndefined, z.string().default("../.model-cache")),
  DATA_DIR: z.preprocess(emptyToUndefined, z.string().default("../data")),
  ADMIN_TOKEN: z.preprocess(emptyToUndefined, z.string().min(MIN_SECRET_LENGTH).optional()),
  IP_HASH_SALT: z.string().min(MIN_SECRET_LENGTH, `IP_HASH_SALT must be at least ${MIN_SECRET_LENGTH} characters`),
  TRUST_PROXY: optionalString,
  CORS_ORIGIN: optionalString,
  ASK_LIMIT_PER_VISITOR_PER_DAY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(20)),
  ASK_CACHED_LIMIT_PER_VISITOR_PER_DAY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(100)),
  ASK_LIMIT_SITE_PER_DAY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(100)),
  MONTHLY_BUDGET_USD: z.preprocess(emptyToUndefined, z.coerce.number().min(0).default(10)),
  BURST_LIMIT_PER_MINUTE: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(60)),
  ASK_BURST_LIMIT_PER_MINUTE: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(10)),
});

/** Parses and validates the environment once at startup; throws with every problem listed. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment:\n  ${problems.join("\n  ")}`);
  }
  const vars = parsed.data;
  const anthropicApiKey = vars.ANTHROPIC_API_KEY ?? null;
  const llmProvider = vars.LLM_PROVIDER ?? (anthropicApiKey ? "anthropic" : "extractive");
  if (llmProvider === "anthropic" && !anthropicApiKey) {
    throw new Error("Invalid environment:\n  LLM_PROVIDER=anthropic needs ANTHROPIC_API_KEY");
  }
  return {
    nodeEnv: vars.NODE_ENV,
    databaseUrl: vars.DATABASE_URL,
    port: vars.PORT,
    logLevel: vars.LOG_LEVEL,
    anthropicApiKey,
    llmProvider,
    embedder: vars.EMBEDDER,
    embeddersToIndex: vars.EMBEDDERS_TO_INDEX,
    searchMode: vars.SEARCH_MODE,
    retrievalTopK: vars.RETRIEVAL_TOP_K,
    modelCacheDir: path.resolve(vars.MODEL_CACHE_DIR),
    dataDir: path.resolve(vars.DATA_DIR),
    adminToken: vars.ADMIN_TOKEN ?? null,
    ipHashSalt: vars.IP_HASH_SALT,
    trustProxy: parseTrustProxy(vars.TRUST_PROXY),
    corsOrigin: vars.CORS_ORIGIN ?? null,
    askLimitPerVisitorPerDay: vars.ASK_LIMIT_PER_VISITOR_PER_DAY,
    askCachedLimitPerVisitorPerDay: vars.ASK_CACHED_LIMIT_PER_VISITOR_PER_DAY,
    askLimitSitePerDay: vars.ASK_LIMIT_SITE_PER_DAY,
    monthlyBudgetUsd: vars.MONTHLY_BUDGET_USD,
    burstLimitPerMinute: vars.BURST_LIMIT_PER_MINUTE,
    askBurstLimitPerMinute: vars.ASK_BURST_LIMIT_PER_MINUTE,
  };
}

/** Express `trust proxy`: a hop count ("1"), a boolean, or a subnet/name list. Unset → do not trust. */
function parseTrustProxy(raw: string | undefined): TrustProxySetting {
  if (raw === undefined || raw === "false") return false;
  if (raw === "true") return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}
