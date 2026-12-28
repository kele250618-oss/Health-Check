<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Lock } from '@element-plus/icons-vue'
import AppLogo from '@/components/AppLogo.vue'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS } from '@/utils/format'

const router = useRouter()
const auth = useAuthStore()
const fromPath = computed(() => (typeof router.currentRoute.value.query.from === 'string' ? router.currentRoute.value.query.from : ''))

/** 根据被拦截的地址推断所需角色，避免只写“无权限” */
const requiredRole = computed(() => {
  const path = fromPath.value
  if (path === '/admin' || path.startsWith('/admin/')) return '系统管理员'
  if (path === '/teacher' || path.startsWith('/teacher/')) return '教师'
  if (path === '/student' || path.startsWith('/student/')) return '学生'
  return ''
})
const currentRole = computed(() => (auth.role ? ROLE_LABELS[auth.role] : ''))

function goHome() {
  router.replace(auth.isAuthenticated ? auth.homePath : '/login')
}
</script>

<template>
  <div class="status-page">
    <div class="status-card">
      <AppLogo />
      <div class="status-card__code">403</div>
      <div class="status-card__icon"><el-icon><Lock /></el-icon></div>
      <h1>权限不足，无法访问该页面</h1>
      <p v-if="requiredRole && currentRole">
        当前账号角色为「{{ currentRole }}」，访问该页面需要「{{ requiredRole }}」角色。
        学生仅可查看本人已发布数据，教师仅可访问已授权班级。
      </p>
      <p v-else>
        当前账号的角色或班级授权不包含此页面。学生仅可查看本人已发布数据，教师仅可访问已授权班级。
      </p>
      <p v-if="fromPath" class="status-card__from">
        你尝试访问的是 <code>{{ fromPath }}</code>。
      </p>
      <div class="status-card__actions">
        <el-button type="primary" size="large" @click="goHome">返回我的首页</el-button>
        <el-button size="large" @click="router.back()">返回上一页</el-button>
      </div>
      <small>如确需访问，请联系系统管理员为账号开通相应班级授权或角色。</small>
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
}

.status-card p {
  margin-top: var(--space-2);
  font-size: var(--text-base);
  line-height: 1.7;
  color: var(--color-text-secondary);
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
</style>
