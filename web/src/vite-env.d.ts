/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" serves every API call from in-memory fixtures (src/api/mock). */
  readonly VITE_API_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
