import { z } from "zod";
import type { Paginated } from "@cs/shared";
import { emptyToUndefined } from "../text-input.js";

export const DEFAULT_PAGE_SIZE = 20;
/** Hard server-side cap on any list endpoint. */
export const MAX_PAGE_SIZE = 100;

export const PaginationQuery = {
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  page_size: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)),
};

export interface PageRequest {
  page: number;
  pageSize: number;
}

export function pageWindow(request: PageRequest): { limit: number; offset: number } {
  return { limit: request.pageSize, offset: (request.page - 1) * request.pageSize };
}

export function toPaginated<T>(items: T[], total: number, request: PageRequest): Paginated<T> {
  return { items, total, page: request.page, page_size: request.pageSize };
}
