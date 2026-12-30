<script setup lang="ts">
import { Bell, Collection, Lock, Memo, User } from '@element-plus/icons-vue'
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

    <section class="role-home__grid" aria-label="院系教务角色功能说明">
      <article class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><Collection /></el-icon>
          <h3>当前可用</h3>
        </div>
        <ul>
          <li><strong>账号与安全：</strong>登录与退出、在个人中心维护显示名、修改密码与查看账号说明。</li>
          <li><strong>站内通知：</strong>查看系统发送给当前账号的通知与公告。</li>
          <li><strong>角色说明：</strong>在本页了解当前角色可用范围与线下办理指引。</li>
        </ul>
      </article>

      <article class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><Lock /></el-icon>
          <h3>权限边界</h3>
        </div>
        <ul>
          <li>不直接访问学生体测成绩、班级名单、免测审核、成绩发布与班级授权等校内体测业务数据。</li>
          <li>成绩录入、复核与账号治理由任课教师及系统管理员按权限处理；后续如开放院系级查询或审批能力，将先通过需求文档单独登记并配置权限。</li>
          <li>本页不调用无权接口，也不展示任何未授权统计或占位假数据；越权访问会进入「无权访问」提示页。</li>
        </ul>
      </article>

      <article class="hc-card hc-card--padded role-card">
        <div class="role-card__head">
          <el-icon aria-hidden="true"><Memo /></el-icon>
          <h3>需要帮助</h3>
        </div>
        <ul>
          <li><strong>学生或教师忘记密码：</strong>先引导其在登录页使用已绑定的邮箱或手机号验证码自助找回（通道可用时）；无法自助找回时，按找回密码页面的线下指引，由系统管理员核验身份后重置临时密码。</li>
          <li><strong>院系教务账号自身忘记密码：</strong>请联系其他管理员或信息化主管部门处理，不能自行重置当前账号。</li>
          <li><strong>通知或账号异常：</strong>记录发生时间与操作步骤，反馈系统管理员核查；请勿向他人透露密码或验证码。</li>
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