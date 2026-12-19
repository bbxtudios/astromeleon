interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css' {}

declare module 'virtual:astromeleon/config' {
  const config: import('./types.js').CmsConfig;
  export default config;
}

declare module 'virtual:astromeleon/runtime' {
  export const projectRootDir: string;
  export const basePath: string;
}

declare module 'virtual:astromeleon/page-routes' {
  const routes: import('./integration/page-routes.js').PageRoute[];
  export default routes;
}

declare module 'virtual:astromeleon/pages' {
  const pages: Record<string, () => Promise<Record<string, unknown>>>;
  export default pages;
}

declare module 'virtual:astromeleon/admin-assets' {
  export const adminJsBundle: string;
  export const adminCssBundle: string;
  export const previewBridgeJsBundle: string;
}
