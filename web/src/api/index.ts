import { createHttpApi } from "./http";
import type { Api } from "./types";

export type { Api, CandidateQuery, DocumentQuery, PageQuery } from "./types";
export { ApiRequestError, isApiRequestError, type ClientErrorCode } from "./errors";

/**
 * Picks the API implementation once at startup. `VITE_API_MOCK=1` loads the in-memory mock
 * (a separate chunk, so the real build never ships the fixtures); anything else talks to /api.
 */
export async function loadApi(): Promise<Api> {
  if (import.meta.env.VITE_API_MOCK === "1") {
    const { createMockApi } = await import("./mock/mockApi");
    return createMockApi();
  }
  return createHttpApi();
}
