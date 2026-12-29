import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

// uni-app Vue 3 + Vite 5.2.8（@dcloudio/vite-plugin-uni 的 peerDependencies 要求精确 5.2.8）。
// H5 开发端口使用 5174，避免与 PC 端 frontend（5173）冲突。
// 开发/构建时请通过 VITE_API_BASE_URL 指定后端根地址，默认 http://127.0.0.1:8080。
export default defineConfig({
  plugins: [uni()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
})
