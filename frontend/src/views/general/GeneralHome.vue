<script setup lang="ts">
import { Bell, Lock, User } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <div class="role-home">
    <section class="hc-card hc-card--padded role-home__hero">
      <div class="role-home__copy">
        <span class="role-home__eyebrow">普通用户端</span>
        <h2>欢迎，{{ auth.user?.displayName || '普通用户' }}</h2>
        <p>
          当前账号为普通用户角色，可使用个人中心维护显示名与密码、查看站内通知。
          校内体测成绩、班级名单与健康档案属于受保护的校内数据，普通用户账号不开放访问。
        </p>
      </div>
      <div class="role-home__actions">
        <router-link class="role-home__action" to="/account">
          <el-icon><User /></el-icon>
          <span>
            <strong>个人中心</strong>
            <small>修改显示名、密码与会话说明</small>
          </span>
        </router-link>
        <router-link class="role-home__action" to="/notifications">
          <el-icon><Bell /></el-icon>
          <span>
            <strong>站内通知</strong>
            <small>查看系统发给当前账号的消息</small>
          </span>
        </router-link>
      </div>
    </section>

    <section class="hc-card hc-card--padded role-home__notice">
      <el-icon aria-hidden="true"><Lock /></el-icon>
      <div>
        <h3>账号安全提示</h3>
        <p>请在个人中心使用真实可用的邮箱或手机号注册的账号妥善保管密码；如忘记密码，可在登录页通过邮箱或短信验证码自助找回。</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.role-home {
  display: grid;
  gap: 18px;
}

.role-home__hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 340px);
  gap: 24px;
  align-items: center;
}

.role-home__eyebrow {
  display: inline-block;
  margin-bottom: 8px;
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.role-home__copy h2 {
  margin: 0 0 10px;
  font-size: 22px;
  letter-spacing: -0.02em;
}

.role-home__copy p,
.role-home__notice p {
  margin: 0;
  color: var(--el-text-color-secondary);
  line-height: 1.75;
}

.role-home__actions {
  display: grid;
  gap: 10px;
}

.role-home__action {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  color: var(--el-text-color-primary);
  text-decoration: none;
  transition: border-color 0.2s ease, transform 0.2s ease;
}

.role-home__action:hover {
  border-color: var(--el-color-primary);
  transform: translateY(-1px);
}

.role-home__action span {
  display: grid;
  gap: 2px;
}

.role-home__action small {
  color: var(--el-text-color-secondary);
}

.role-home__notice {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.role-home__notice h3 {
  margin: 0 0 4px;
  font-size: 15px;
}

@media (max-width: 820px) {
  .role-home__hero {
    grid-template-columns: 1fr;
  }
}
</style>