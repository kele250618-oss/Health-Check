// A17 隔离前端开发服务器（不写生产代码、不改 vite.config.ts）：
// 5173 的 Vite 进程在 02:23 并发 `npm ci` 后 esbuild 服务失效，故在 5174 以同一工作区源码起隔离实例；
// /api 代理到 18080，并把 Origin 归一化为后端 CORS 白名单内的 http://127.0.0.1:5173。
import { createServer } from '../../../../frontend/node_modules/vite/dist/node/index.js'
import vue from '../../../../frontend/node_modules/@vitejs/plugin-vue/dist/index.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../../../..')
const FRONTEND = path.join(ROOT, 'frontend')
const PORT = Number(process.env.A17_DEV_PORT || 5174)
const TARGET = process.env.A17_PROXY_TARGET || 'http://127.0.0.1:18080'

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
      // 忽略并发测试/构建临时目录，避免 chokidar 对临时文件 EBUSY 导致 watcher 崩溃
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
console.log(`A17_ISOLATED_VITE_READY http://127.0.0.1:${PORT} -> ${TARGET}`)


