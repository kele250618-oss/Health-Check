/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 后端 API 根地址（不含 /api/v1/app），默认 http://127.0.0.1:8080 */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>
  export default component
}
