import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadApi } from "./api";
import { App } from "./App";
import "./index.css";

const api = await loadApi();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
);
