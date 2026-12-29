<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Lock } from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS } from '@/utils/format'

const router = useRouter()
const auth = useAuthStore()
const switching = ref(false)
const fromPath = computed(() => {
  const raw = router.currentRoute.value.query.from
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return ''
  // 仅展示内部路径本身，去掉可能携带的查询参数，避免把敏感参数再次渲染出来
  return raw.split(/[?#]/)[0].slice(0, 120)
})

/** 根据被拦截的地址推断所需角色，避免只写“无权限” */
const requiredRole = computed(() => {
  const path = fromPath.value
  if (path === '/admin' || path.startsWith('/admin/')) return '系统管理员'
  if (path === '/teacher' || path.startsWith('/teacher/')) return path.includes('/growth/') || path.includes('/prescriptions')
    ? '教师或系统管理员'
    : '教师'
  if (path === '/student' || path.startsWith('/student/')) return '学生'
  if (path === '/general' || path.startsWith('/general/')) return '普通用户'
  if (path === '/academic-affairs' || path.startsWith('/academic-affairs/')) return '院系教务'
  return ''
})
const currentRole = computed(() => (auth.role ? ROLE_LABELS[auth.role] : ''))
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
      <div class="status-card__code">403</div>
      <div class="status-card__icon" aria-hidden="true"><el-icon><Lock /></el-icon></div>
      <h1>权限不足，无法访问该页面</h1>
      <p v-if="requiredRole && currentRole">
        当前账号角色为「{{ currentRole }}」，该功能面向「{{ requiredRole }}」。账号仅能访问自身角色与已授权班级的数据。
      </p>
      <p v-else>
        当前账号的角色或班级授权不包含此页面。学生仅可查看本人已发布数据，教师仅可访问已授权班级。
      </p>
      <p v-if="fromPath" class="status-card__from">
        你尝试访问的是 <code>{{ fromPath }}</code>。
      </p>
      <div class="status-card__actions">
        <el-button type="primary" size="large" @click="goHome">{{ homeLabel }}</el-button>
        <el-button v-if="auth.isAuthenticated" size="large" :loading="switching" @click="switchAccount">
          切换账号
        </el-button>
        <el-button size="large" @click="router.back()">返回上一页</el-button>
      </div>
      <small>
        {{ auth.isAuthenticated ? '回到工作台后，可在页头使用全局功能搜索查找你有权访问的页面。' : '登录后可回到你的角色工作台继续操作。' }}
        如确需访问，请联系系统管理员为账号开通相应角色或班级授权；忘记密码可在登录页查看找回指引。
      </small>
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
  max-width: 520px;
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
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: var(--text-lg);
}

.status-card h1 {
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: 0;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.status-card p {
  margin-top: var(--space-2);
  font-size: var(--text-base);
  line-height: 1.7;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.status-card__from {
  margin-top: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}

.status-card code {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  background: var(--color-bg-muted);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);
  white-space: normal;
  overflow-wrap: anywhere;
}

.status-card__actions {
  display: flex;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-5);
  flex-wrap: wrap;
}

.status-card small {
  display: block;
  margin-top: var(--space-4);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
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