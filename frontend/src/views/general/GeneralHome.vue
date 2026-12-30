<script setup lang="ts">
import { Bell, Collection, Lock, Memo, User } from '@element-plus/icons-vue'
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
          当前账号为普通用户角色，可使用个人中心维护显示名与密码、查看站内通知并管理账号安全。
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

    <section class="role-home__grid" aria-label="普通用户角色功能说明">
      <article class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><Collection /></el-icon>
          <h3>当前可用</h3>
        </div>
        <ul>
          <li><strong>个人中心：</strong>查看角色说明，修改显示名与密码，了解会话与安全设置。</li>
          <li><strong>站内通知：</strong>查看系统发送给当前账号的通知与公告。</li>
          <li><strong>账号入口：</strong>登录与退出、注册账号；已绑定邮箱或手机号且通道可用时，可在登录页通过验证码自助找回密码。</li>
        </ul>
      </article>

      <article class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><Lock /></el-icon>
          <h3>权限边界</h3>
        </div>
        <ul>
          <li>不开放校内体测成绩、班级名单、教师/管理员工作台与健康档案。</li>
          <li>无权限页面会进入「无权访问」提示页并提供返回我的工作台等恢复路径，不会展示任何校内统计或占位假数据。</li>
          <li>角色由系统管理员维护，普通用户不能自行切换或提升角色权限。</li>
        </ul>
      </article>

      <article class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><Memo /></el-icon>
          <h3>需要帮助</h3>
        </div>
        <ul>
          <li><strong>忘记密码：</strong>未绑定邮箱/手机号或验证码通道暂未配置时，请按找回密码页面的线下办理指引，联系任课教师、院系教务或系统管理员登记，由管理员核验身份后重置临时密码。</li>
          <li><strong>账号停用或信息有误：</strong>请联系系统管理员核实处理，不要重复注册多个账号。</li>
          <li><strong>页面加载失败：</strong>可先刷新重试；仍失败时记录发生时间与操作步骤并反馈管理员。请勿向他人透露密码或验证码。</li>
        </ul>
      </article>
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

.role-home__copy p {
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

.role-home__action:hover,
.role-home__action:focus-visible {
  border-color: var(--el-color-primary);
  transform: translateY(-1px);
}

.role-home__action:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}

.role-home__action span {
  display: grid;
  gap: 2px;
}

.role-home__action small {
  color: var(--el-text-color-secondary);
}

.role-home__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.role-card {
  min-width: 0;
}

.role-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.role-card__head .el-icon {
  color: var(--el-color-primary);
  font-size: 18px;
}

.role-card__head h3 {
  margin: 0;
  font-size: 16px;
}

.role-card ul {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 8px;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  line-height: 1.75;
}

.role-card li strong {
  color: var(--el-text-color-primary);
  font-weight: 600;
}

@media (max-width: 1024px) {
  .role-home__grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 820px) {
  .role-home__hero {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .role-home__action {
    transition: none;
  }

  .role-home__action:hover,
  .role-home__action:focus-visible {
    transform: none;
  }
}
</style>