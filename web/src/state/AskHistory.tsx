import type { AskResponse } from "@cs/shared";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface HistoryEntry {
  /** `response.question` is the redacted question the server searched with. */
  response: AskResponse;
  /** The question as the user typed it (this tab only, never sent anywhere else). */
  typedQuestion: string;
  orderId: string | null;
  askedAt: string;
  rating: 1 | -1 | null;
}

interface AskHistory {
  entries: HistoryEntry[];
  add(entry: HistoryEntry): void;
  setRating(id: string, rating: 1 | -1): void;
}

const MAX_ENTRIES = 30;

/**
 * Responses recorded before `cs_note` existed (or a stale cached shape) may lack it: read it as null so
 * every consumer can rely on the current contract.
 */
export function normalizeEntry(entry: HistoryEntry): HistoryEntry {
  const response = entry.response as Partial<AskResponse> & AskResponse;
  return response.cs_note === undefined ? { ...entry, response: { ...response, cs_note: null } } : entry;
}
const AskHistoryContext = createContext<AskHistory | null>(null);

/** Questions asked in this tab, kept in memory only: it lasts until the tab reloads. */
export function AskHistoryProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);

  const add = useCallback((entry: HistoryEntry) => {
    const normalized = normalizeEntry(entry);
    setEntries((prev) => [normalized, ...prev.filter((e) => e.response.id !== normalized.response.id)].slice(0, MAX_ENTRIES));
  }, []);

  const setRating = useCallback((id: string, rating: 1 | -1) => {
    setEntries((prev) => prev.map((e) => (e.response.id === id ? { ...e, rating } : e)));
  }, []);

  const value = useMemo(() => ({ entries, add, setRating }), [entries, add, setRating]);
  return <AskHistoryContext.Provider value={value}>{children}</AskHistoryContext.Provider>;
}

export function useAskHistory(): AskHistory {
  const value = useContext(AskHistoryContext);
  if (!value) throw new Error("useAskHistory must be used inside <AskHistoryProvider>");
  return value;
}
