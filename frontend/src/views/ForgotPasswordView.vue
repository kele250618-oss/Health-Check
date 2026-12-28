<script setup lang="ts">
import AppLogo from '@/components/AppLogo.vue'
</script>

<template>
  <main class="guide-page" aria-labelledby="forgot-password-title">
    <div class="guide-shell">
      <header class="guide-top">
        <RouterLink class="guide-brand" to="/login" aria-label="FitInsight 登录页">
          <AppLogo />
        </RouterLink>
        <span class="guide-kicker">公开指引</span>
      </header>

      <article class="guide-card">
        <p class="guide-eyebrow">账号指引</p>
        <h1 id="forgot-password-title">忘记密码</h1>
        <p class="guide-lead">
          当前系统未启用短信或邮箱自助找回，也不开放公开自助注册。如忘记密码，请联系任课教师、院系教务或系统管理员登记，由系统管理员核验身份后重置密码并发放临时密码。
        </p>

        <section class="guide-section" aria-labelledby="forgot-password-steps-title">
          <h2 id="forgot-password-steps-title">重置密码步骤</h2>
          <ol class="guide-steps">
            <li>
              <span class="step-title">确认账号类型与本人身份信息</span>
              <span class="step-desc">准备姓名、学号/工号、班级等本人身份信息，便于后续核验。</span>
            </li>
            <li>
              <span class="step-title">联系任课教师、院系教务或系统管理员登记</span>
              <span class="step-desc">通过校内正式渠道说明需要处理体测系统账号密码问题。</span>
            </li>
            <li>
              <span class="step-title">由系统管理员重置密码并发放临时密码</span>
              <span class="step-desc">身份核验通过后，系统管理员在“账号管理”中重置密码，并一次性告知临时密码。</span>
            </li>
            <li>
              <span class="step-title">使用临时密码登录并修改密码</span>
              <span class="step-desc">首次登录后须先修改密码；修改成功后原密码和旧登录会话失效，请使用新密码重新登录，之后可在“个人中心”继续修改密码和显示名。</span>
            </li>
            <li class="step-item--safety">
              <span class="step-title">安全提示</span>
              <span class="step-desc">任何工作人员不会索要你的原密码，不要把密码发给他人或发在群聊中。</span>
            </li>
          </ol>
        </section>

        <div class="guide-actions">
          <RouterLink class="guide-btn" to="/login">返回登录</RouterLink>
          <RouterLink class="guide-link" to="/register">账号开通说明</RouterLink>
        </div>

        <p class="guide-note">本页面仅提供密码重置指引，不会提交任何重置请求。</p>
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

.guide-steps {
  margin: var(--space-3) 0 0;
  padding-left: 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: var(--text-base);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.guide-steps li {
  padding-left: 2px;
}

.guide-steps li::marker {
  color: var(--color-primary);
  font-weight: 600;
}

.step-title {
  display: block;
  font-weight: 600;
  color: var(--color-text-primary);
}

.step-desc {
  display: block;
  margin-top: 2px;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.step-item--safety {
  padding: 10px 12px;
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
}

.step-item--safety .step-title {
  color: var(--color-warning);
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
