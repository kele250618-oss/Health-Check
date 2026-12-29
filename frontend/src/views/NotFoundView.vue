<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { InfoFilled } from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const switching = ref(false)
const homeLabel = computed(() => (auth.isAuthenticated ? '返回我的工作台' : '前往登录'))

function goHome() {
  router.replace(auth.isAuthenticated ? auth.homePath : '/login')
}

async function switchAccount() {
  if (switching.value) return
  switching.value = true
  try {
    await auth.logout()
  } catch {
    // 本地会话已在 logout 的 finally 中清理，网络失败不阻塞回登录页
  } finally {
    switching.value = false
    await router.replace('/login')
  }
}
</script>

<template>
  <div class="status-page">
    <div class="status-card">
      <AppLogo />
      <div class="status-card__code">404</div>
      <div class="status-card__icon" aria-hidden="true"><el-icon><InfoFilled /></el-icon></div>
      <h1>页面不存在</h1>
      <p>
        你访问的地址不存在，或链接已经失效。可以回到工作台重新进入目标功能；登录后也可在页头使用全局功能搜索。
      </p>
      <p class="status-card__hint">
        {{ auth.isAuthenticated
          ? '如果是从通知、收藏或他人分享的链接进入，请确认地址完整；也可以切换账号后重试。'
          : '如果链接来自通知或他人分享，请先登录后再从通知中心或工作台进入。' }}
      </p>
      <div class="status-card__actions">
        <el-button type="primary" size="large" @click="goHome">{{ homeLabel }}</el-button>
        <el-button v-if="auth.isAuthenticated" size="large" :loading="switching" @click="switchAccount">
          切换账号
        </el-button>
        <el-button v-else size="large" @click="router.push('/register')">注册账号</el-button>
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

.status-card__hint {
  font-size: var(--text-sm) !important;
  color: var(--color-text-tertiary) !important;
}

.status-card__actions {
  display: flex;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-5);
  flex-wrap: wrap;
}

@media (max-width: 480px) {
  .status-card {
    padding: var(--space-5) var(--space-4) var(--space-5);
  }

  .status-card__actions :deep(.el-button) {
    flex: 1 1 100%;
    margin-left: 0;
  }
}
</style>