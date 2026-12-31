/// <reference types="vite/client" />

/** True when the build has Neon Auth settings. Set in vite.config.ts. */
declare const __LIVE__: boolean;

interface ImportMetaEnv {
  /** API base, default /api/v1 on this site. */
  readonly VITE_API_URL?: string;
  /** Service account email that Google Sheets must be shared with. */
  readonly VITE_SHEETS_SHARE_EMAIL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
