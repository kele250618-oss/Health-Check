import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import './styles/main.css'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { clearCsrfToken, setUnauthorizedHandler } from './api/http'
import { initializeTheme } from './composables/useTheme'

initializeTheme()
const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)
app.use(ElementPlus, { locale: zhCn })
app.mount('#app')

// 会话失效（401）时清理本地登录态并回到登录页，避免受保护页面残留旧数据
setUnauthorizedHandler(() => {
  const auth = useAuthStore(pinia)
  auth.user = null
  clearCsrfToken()
  const current = router.currentRoute.value
  if (current.name !== 'login' && current.meta.roles) {
    router.replace({ name: 'login', query: { redirect: current.fullPath } })
  }
})
