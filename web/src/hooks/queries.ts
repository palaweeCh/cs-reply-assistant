import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApi } from "../api/ApiContext";
import type { CandidateQuery, DocumentQuery, PageQuery } from "../api/types";

export const queryKeys = {
  health: ["health"] as const,
  orders: ["orders"] as const,
  order: (id: string) => ["order", id] as const,
  suggested: (orderId: string | null) => ["suggested", orderId] as const,
  quota: ["quota"] as const,
  whoami: (token: string | null) => ["whoami", token] as const,
  stats: ["admin", "stats"] as const,
  documents: (q: DocumentQuery) => ["admin", "documents", q] as const,
  document: (id: string) => ["admin", "document", id] as const,
  candidates: (q: CandidateQuery) => ["admin", "candidates", q] as const,
  candidate: (id: string) => ["admin", "candidate", id] as const,
  queries: (q: PageQuery) => ["admin", "queries", q] as const,
  evalRuns: ["admin", "eval-runs"] as const,
  evalRun: (id: string) => ["admin", "eval-run", id] as const,
  piiReport: ["admin", "pii-report"] as const,
};

export function useHealth() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.health, queryFn: () => api.health() });
}

export function useOrders() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.orders, queryFn: () => api.listOrders(), staleTime: 5 * 60_000 });
}

export function useOrder(orderId: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.order(orderId ?? ""),
    queryFn: () => api.getOrder(orderId!),
    enabled: orderId !== null,
    staleTime: 5 * 60_000,
  });
}

export function useSuggestedQuestions(orderId: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.suggested(orderId),
    queryFn: () => api.suggestedQuestions(orderId),
    staleTime: 5 * 60_000,
  });
}

export function useQuota() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.quota, queryFn: () => api.getQuota() });
}

export function useStats() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.stats, queryFn: () => api.stats() });
}

export function useDocuments(query: DocumentQuery) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.documents(query), queryFn: () => api.listDocuments(query), placeholderData: keepPreviousData });
}

export function useDocument(id: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.document(id), queryFn: () => api.getDocument(id) });
}

export function useCandidates(query: CandidateQuery) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.candidates(query), queryFn: () => api.listCandidates(query), placeholderData: keepPreviousData });
}

export function useCandidate(id: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.candidate(id), queryFn: () => api.getCandidate(id) });
}

export function useQueryLog(query: PageQuery) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.queries(query), queryFn: () => api.listQueries(query), placeholderData: keepPreviousData });
}

export function useEvalRuns() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.evalRuns, queryFn: () => api.listEvalRuns() });
}

export function useEvalRun(id: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.evalRun(id), queryFn: () => api.getEvalRun(id) });
}

export function usePiiReport() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.piiReport, queryFn: () => api.piiReport() });
}
