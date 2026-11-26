import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { createMockApi } from "../src/api/mock/mockApi";
import type { Api } from "../src/api/types";
import { AppProviders, AppRoutes } from "../src/App";

/** Renders the whole app (shell + routes) at `path` against the given API (the in-memory mock by default). */
export function renderApp(path: string, api: Api = createMockApi({ delayMs: 0, askDelayMs: 0 })) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders api={api} queryClient={queryClient}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  return { ...utils, user, api, queryClient };
}
