// EXAM-03 隔离前端开发服务器：同一工作区源码 + 代理到隔离后端 + Origin 归一化。
// 用于让浏览器直接走真实的 Vite 代理（保留 EventSource 等流式响应），
// 避免 EXAM-03 lifecycle 的 Playwright API 拦截把 Accept 改成 application/json 后
// 影响 /api/v1/notifications/stream。只写本证据目录，不改生产配置。
import { createServer } from '../../../../frontend/node_modules/vite/dist/node/index.js'
import vue from '../../../../frontend/node_modules/@vitejs/plugin-vue/dist/index.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../../../..')
const FRONTEND = path.join(ROOT, 'frontend')
const PORT = Number(process.env.EXAM03_DEV_PORT || 5178)
const TARGET = process.env.EXAM03_PROXY_TARGET || 'http://127.0.0.1:18084'

const server = await createServer({
  root: FRONTEND,
  configFile: false,
  plugins: [vue()],
  resolve: { alias: { '@': path.join(FRONTEND, 'src') } },
  server: {
    host: '127.0.0.1',
    port: PORT,
    strictPort: true,
    watch: {
      ignored: ['**/__tests__/**', '**/*.tmp', '**/*.tmpdir/**', '**/.tmp-*/**', '**/.tmp-*', '**/dist/**', '**/node_modules/**'],
    },
    proxy: {
      '/api': {
        target: TARGET,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('origin', 'http://127.0.0.1:5173')
          })
        },
      },
    },
  },
  logLevel: 'info',
})
await server.listen()
console.log(`EXAM03_ISOLATED_VITE_READY http://127.0.0.1:${PORT} -> ${TARGET}`)
