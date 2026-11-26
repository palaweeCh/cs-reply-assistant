import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, type ComponentType, type ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { ApiProvider } from "./api/ApiContext";
import { ApiRequestError } from "./api/errors";
import type { Api } from "./api/types";
import { AppShell } from "./components/layout/AppShell";
import { AskPage } from "./pages/AskPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OrderPage } from "./pages/OrderPage";
import { AdminAuthProvider } from "./state/AdminAuth";
import { AskHistoryProvider } from "./state/AskHistory";

// The Ask page loads first; the admin and About pages are separate chunks fetched on first visit.
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const AboutPage = named(() => import("./pages/AboutPage"), "AboutPage");
const OverviewPage = named(() => import("./pages/admin/OverviewPage"), "OverviewPage");
const DocumentsPage = named(() => import("./pages/admin/DocumentsPage"), "DocumentsPage");
const DocumentDetailPage = named(() => import("./pages/admin/DocumentDetailPage"), "DocumentDetailPage");
const ReviewQueuePage = named(() => import("./pages/admin/ReviewQueuePage"), "ReviewQueuePage");
const CandidateDetailPage = named(() => import("./pages/admin/CandidateDetailPage"), "CandidateDetailPage");
const EvalPage = named(() => import("./pages/admin/EvalPage"), "EvalPage");
const EvalRunPage = named(() => import("./pages/admin/EvalRunPage"), "EvalRunPage");
const QueryLogPage = named(() => import("./pages/admin/QueryLogPage"), "QueryLogPage");

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Retry once, and only when the server says the same request can succeed.
        retry: (failureCount, error) => failureCount < 1 && error instanceof ApiRequestError && error.retryable && error.status !== 429,
      },
      mutations: { retry: false },
    },
  });
}

export function AppProviders({ api, queryClient, children }: { api: Api; queryClient: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider api={api}>
        <AdminAuthProvider>
          <AskHistoryProvider>{children}</AskHistoryProvider>
        </AdminAuthProvider>
      </ApiProvider>
    </QueryClientProvider>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<AskPage />} />
        <Route path="orders/:orderId" element={<OrderPage />} />
        <Route path="admin" element={<OverviewPage />} />
        <Route path="admin/documents" element={<DocumentsPage />} />
        <Route path="admin/documents/:documentId" element={<DocumentDetailPage />} />
        <Route path="admin/review" element={<ReviewQueuePage />} />
        <Route path="admin/review/:candidateId" element={<CandidateDetailPage />} />
        <Route path="admin/eval" element={<EvalPage />} />
        <Route path="admin/eval/:runId" element={<EvalRunPage />} />
        <Route path="admin/queries" element={<QueryLogPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App({ api }: { api: Api }) {
  const queryClient = createQueryClient();
  return (
    <BrowserRouter>
      <AppProviders api={api} queryClient={queryClient}>
        <AppRoutes />
      </AppProviders>
    </BrowserRouter>
  );
}
