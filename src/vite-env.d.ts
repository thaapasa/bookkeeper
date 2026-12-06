/// <reference types="vite/client" />

/** The build ID of the running client, the same as in /version.json. */
declare const __BUILD_ID__: string;

interface ImportMetaEnv {
  /** Set to `false` in `.env.local` to hide the TanStack Query devtools button. */
  readonly VITE_QUERY_DEVTOOLS?: string;
}
