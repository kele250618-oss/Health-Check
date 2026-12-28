<script setup lang="ts">
import { useRouter } from 'vue-router'
import { InfoFilled } from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()

function goHome() {
  router.replace(auth.isAuthenticated ? auth.homePath : '/login')
}
</script>

<template>
  <div class="status-page">
    <div class="status-card">
      <AppLogo />
      <div class="status-card__code">404</div>
      <div class="status-card__icon" aria-hidden="true"><el-icon><InfoFilled /></el-icon></div>
      <h1>页面不存在</h1>
      <p>你访问的地址不存在，或链接已经失效。请检查地址是否正确，或返回首页继续操作。</p>
      <div class="status-card__actions">
        <el-button type="primary" size="large" @click="goHome">返回首页</el-button>
        <el-button size="large" @click="router.back()">返回上一页</el-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.status-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-5);
  background: var(--color-bg-page);
}

.status-card {
  position: relative;
  width: 100%;
  max-width: 480px;
  padding: var(--space-6) 36px 28px;
  text-align: center;
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
}

.status-card :deep(.brand) {
  justify-content: center;
}

.status-card__code {
  position: absolute;
  right: var(--space-5);
  top: var(--space-3);
  font-family: var(--font-mono);
  font-size: var(--text-2xl);
  font-weight: 600;
  color: var(--color-border);
  line-height: 1;
  pointer-events: none;
}

.status-card__icon {
  width: 44px;
  height: 44px;
  margin: var(--space-5) auto var(--space-3);
  border-radius: var(--radius-xl);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-lg);
}

.status-card h1 {
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: 0;
  color: var(--color-text-primary);
}

.status-card p {
  margin-top: var(--space-2);
  font-size: var(--text-base);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.status-card__actions {
  display: flex;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-5);
  flex-wrap: wrap;
}
</style>
