<script setup lang="ts">
import { Bell, Collection, Lock, User } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <div class="role-home">
    <section class="hc-card hc-card--padded role-home__hero">
      <div class="role-home__copy">
        <span class="role-home__eyebrow">院系教务端</span>
        <h2>欢迎，{{ auth.user?.displayName || '院系教务' }}</h2>
        <p>
          院系教务账号可用于登录系统、维护个人账号信息与查看站内通知。
          学生体测成绩录入、复核、免测审核与班级授权由任课教师及系统管理员按权限处理，本角色不直接开放校内体测业务数据。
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
        <h3>角色权限边界</h3>
        <p>
          如学生或教师忘记密码，可先引导其通过登录页邮箱/短信验证码自助找回；
          无法自助找回时，由系统管理员核验身份并重置临时密码。院系教务账号自身忘记密码时，请联系其他管理员或信息化主管部门处理。
        </p>
      </div>
    </section>

    <section class="hc-card hc-card--padded role-home__notice">
      <el-icon aria-hidden="true"><Collection /></el-icon>
      <div>
        <h3>当前可用功能</h3>
        <p>登录与退出、个人资料显示名维护、修改密码、站内通知查看。后续如开放院系级查询或审批能力，将通过需求文档单独登记并配置权限。</p>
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