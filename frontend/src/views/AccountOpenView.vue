<script setup lang="ts">
import AppLogo from '@/components/AppLogo.vue'
</script>

<template>
  <main class="guide-page" aria-labelledby="account-open-title">
    <div class="guide-shell">
      <header class="guide-top">
        <RouterLink class="guide-brand" to="/login" aria-label="FitInsight 登录页">
          <AppLogo />
        </RouterLink>
        <span class="guide-kicker">公开指引</span>
      </header>

      <article class="guide-card">
        <p class="guide-eyebrow">账号指引</p>
        <h1 id="account-open-title">账号开通说明</h1>
        <p class="guide-lead">
          本系统不开放公开自助注册，也不提供短信/邮箱验证码或自助找回。学生与教师账号须先核对名单，再由系统管理员在“账号管理”中统一创建，或通过 CSV 批量导入。
        </p>

        <section class="guide-section" aria-labelledby="account-open-roles">
          <h2 id="account-open-roles">按角色开通方式</h2>
          <ul class="role-list">
            <li class="role-item">
              <h3>学生</h3>
              <p>先由任课教师或院系教务核对姓名、学号、班级信息，再由系统管理员统一创建账号。</p>
            </li>
            <li class="role-item">
              <h3>教师</h3>
              <p>请所在院系教务或教学负责人核对姓名、工号和院系，再由系统管理员创建账号并配置班级授权。</p>
            </li>
            <li class="role-item">
              <h3>管理员</h3>
              <p>请联系学校信息化主管部门核实管理职责，由系统管理员开通账号。</p>
            </li>
          </ul>
          <p>院系教务是线下登记/核验联络人，不是系统角色。普通用户当前未开放，后续按 APP-01 另行规划。</p>
        </section>

        <section class="guide-section" aria-labelledby="account-open-password">
          <h2 id="account-open-password">初始账号与密码</h2>
          <p>初始账号与密码由系统管理员统一发放，请勿在群聊、邮件或公共文档中传播密码。登录后可在“个人中心”修改显示名和密码。</p>
          <p>忘记密码时，请通过下方“忘记密码？”查看对应身份的办理步骤。重置后的临时密码仅展示一次，首次登录必须修改密码。修改成功后原密码和旧登录会话失效，请使用新密码重新登录。</p>
          <p>账号被停用时，请联系系统管理员核实账号状态。停用期间无法重置密码。</p>
        </section>

        <div class="guide-actions">
          <RouterLink class="guide-btn" to="/login">返回登录</RouterLink>
          <RouterLink class="guide-link" to="/forgot-password">忘记密码？</RouterLink>
        </div>

        <p class="guide-note">本页面仅提供账号开通说明，不提供注册申请或提交入口。</p>
      </article>
    </div>
  </main>
</template>

<style scoped>
.guide-page {
  min-height: 100vh;
  padding: var(--space-6) var(--space-4);
  background: var(--color-bg-page);
  color: var(--color-text-primary);
}

.guide-shell {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
}

.guide-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-5);
  padding: 0 4px;
}

.guide-brand {
  display: inline-flex;
  align-items: center;
  border-radius: var(--radius-md);
  text-decoration: none;
}

.guide-brand:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 3px;
}

.guide-kicker {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
  white-space: nowrap;
}

.guide-card {
  padding: var(--space-6);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-card);
}

.guide-eyebrow {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-primary);
  letter-spacing: 0.04em;
}

.guide-card h1 {
  margin-top: 6px;
  font-size: var(--text-2xl);
  line-height: 1.3;
  font-weight: 600;
  color: var(--color-text-primary);
}

.guide-lead {
  margin-top: var(--space-3);
  font-size: var(--text-base);
  line-height: 1.8;
  color: var(--color-text-secondary);
}

.guide-section {
  margin-top: var(--space-5);
}

.guide-section h2 {
  font-size: var(--text-md);
  line-height: 1.5;
  font-weight: 600;
  color: var(--color-text-primary);
}

.guide-section > p {
  margin-top: var(--space-2);
  font-size: var(--text-base);
  line-height: 1.75;
  color: var(--color-text-secondary);
}

.role-list {
  list-style: none;
  margin: var(--space-3) 0 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.role-item {
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-muted);
}

.role-item h3 {
  font-size: var(--text-base);
  line-height: 1.5;
  font-weight: 600;
  color: var(--color-text-primary);
}

.role-item p {
  margin-top: 4px;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.guide-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
  margin-top: var(--space-6);
  padding-top: var(--space-5);
  border-top: 1px solid var(--color-border);
}

.guide-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 20px;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-bg-surface);
  font-size: var(--text-base);
  font-weight: 600;
  text-decoration: none;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease;
}

.guide-btn:hover {
  background: var(--color-primary-hover);
  border-color: var(--color-primary-hover);
}

.guide-btn:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.guide-link {
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-primary);
  text-decoration: none;
  border-radius: var(--radius-sm);
}

.guide-link:hover {
  text-decoration: underline;
}

.guide-link:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.guide-note {
  margin-top: var(--space-4);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

@media (max-width: 520px) {
  .guide-page {
    padding: var(--space-5) var(--space-4);
  }

  .guide-card {
    padding: var(--space-5) 18px;
  }

  .guide-card h1 {
    font-size: var(--text-xl);
  }
}
</style>
