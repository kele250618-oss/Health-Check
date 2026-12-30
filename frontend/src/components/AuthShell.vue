<script setup lang="ts">
import AppLogo from '@/components/AppLogo.vue'
import DemoBadge from '@/components/DemoBadge.vue'
import { useTheme } from '@/composables/useTheme'

withDefaults(
  defineProps<{
    eyebrow: string
    title: string
    titleId?: string
    lead?: string
    cardSize?: 'sm' | 'md' | 'lg'
    /** login：55/45 浅色渐变品牌布局；default：注册/找回沿用原有公开认证页布局 */
    variant?: 'default' | 'login'
    showDemoBadge?: boolean
  }>(),
  { titleId: '', lead: '', cardSize: 'md', variant: 'default', showDemoBadge: true },
)

const { resolvedTheme } = useTheme()
</script>

<template>
  <main class="auth-shell" :class="{ 'auth-shell--login': variant === 'login' }" :aria-labelledby="titleId || undefined">
    <section class="auth-shell__story">
      <slot name="decor" />
      <header class="auth-shell__top">
        <AppLogo :light="resolvedTheme === 'dark'" />
        <DemoBadge v-if="showDemoBadge" small text="演示规则 · 模拟数据" />
      </header>
      <div class="auth-shell__intro">
        <div class="eyebrow auth-shell__eyebrow">
          <span class="auth-shell__line" aria-hidden="true"></span>{{ eyebrow }}
        </div>
        <h1 :id="titleId || undefined">{{ title }}</h1>
        <p v-if="lead" class="auth-shell__lead">{{ lead }}</p>
        <div v-if="$slots.intro" class="auth-shell__extra">
          <slot name="intro" />
        </div>
      </div>
    </section>

    <section class="auth-shell__panel">
      <div class="auth-shell__card" :class="`auth-shell__card--${cardSize}`">
        <div class="auth-shell__mobile-brand"><AppLogo /></div>
        <slot />
      </div>
    </section>
  </main>
</template>

<style scoped>
/* 公开认证页统一外壳：默认（注册/找回）为左侧系统说明、右侧表单卡片的纯色分隔；
   登录页 variant="login" 使用浅灰绿渐变画布、轻量品牌装饰与 55/45 分栏。 */
.auth-shell {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr) minmax(460px, 1fr);
  background: var(--color-bg-page);
}

.auth-shell__story {
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  display: flex;
  flex-direction: column;
  padding: var(--space-6) 48px;
  color: var(--color-sidebar-text);
  background: var(--color-sidebar-bg);
  border-right: 1px solid var(--color-sidebar-border);
}

.auth-shell__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.auth-shell__intro {
  margin: auto 0;
  padding: 40px 0;
  max-width: 520px;
}

.auth-shell__eyebrow {
  color: var(--color-sidebar-text-muted);
}

.auth-shell__line {
  width: 16px;
  height: 2px;
  background: var(--color-sidebar-accent);
  border-radius: 0;
}

.auth-shell__intro h1 {
  margin: 10px 0 0;
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.02em;
  color: var(--color-sidebar-text-strong);
}

.auth-shell__lead {
  margin-top: var(--space-3);
  font-size: var(--text-md);
  line-height: 1.7;
  color: var(--color-sidebar-text);
}

.auth-shell__extra {
  margin-top: var(--space-4);
}

.auth-shell__panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: var(--space-6) 40px;
}

.auth-shell__card {
  flex: none;
  margin-block: auto;
  width: 100%;
  padding: 28px 32px;
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-card);
}

.auth-shell__card--sm { max-width: 440px; }
.auth-shell__card--md { max-width: 520px; }
.auth-shell__card--lg { max-width: 640px; }

.auth-shell__mobile-brand {
  display: none;
  margin-bottom: var(--space-5);
}

@media (max-width: 1080px) {
  .auth-shell {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
    grid-template-rows: auto;
    grid-template-columns: 1fr;
  }
  .auth-shell__story { display: none; }
  .auth-shell__panel {
    display: block;
    overflow: visible;
    scrollbar-gutter: auto;
    padding: var(--space-5) var(--space-4);
  }
  .auth-shell__card { margin: 0 auto; }
  .auth-shell__mobile-brand { display: block; }
}

@media (max-width: 520px) {
  .auth-shell__card { padding: var(--space-5) 18px; }
}

/* ============================================================
   登录页 variant：55/45 品牌视觉区 + 登录卡片，浅灰绿渐变画布
   说明：仅登录页启用；注册/找回仍走上面的公开认证页默认布局。
   浅色渐变与弥散阴影取本次设计稿值，并以登录页局部变量承载；
   文字、边框、语义色和暗色主题仍全部使用全局令牌。
   ============================================================ */
.auth-shell.auth-shell--login {
  --auth-login-bg-start: #F4F6F5;
  --auth-login-bg-end: #EEF2F0;
  --auth-login-card-shadow:
    0 30px 72px -42px rgba(15, 23, 42, 0.26),
    0 10px 24px -16px rgba(15, 23, 42, 0.08);

  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 55fr) minmax(0, 45fr);
  background: linear-gradient(140deg, var(--auth-login-bg-start) 0%, var(--auth-login-bg-end) 100%);
}

:global(html.dark .auth-shell.auth-shell--login) {
  --auth-login-bg-start: var(--color-bg-page);
  --auth-login-bg-end: var(--color-bg-muted);
  --auth-login-card-shadow:
    0 30px 72px -38px rgba(0, 0, 0, 0.62),
    0 8px 20px -12px rgba(0, 0, 0, 0.34);
}

.auth-shell--login .auth-shell__story {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: clamp(28px, 3.2vw, 44px) clamp(36px, 4.6vw, 72px) clamp(28px, 3.2vw, 44px);
  color: var(--color-text-primary);
  background: transparent;
  border-right: 0;
  scrollbar-gutter: auto;
}

.auth-shell--login .auth-shell__top {
  position: relative;
  z-index: 2;
  justify-content: flex-start;
}

.auth-shell--login .auth-shell__intro {
  position: relative;
  z-index: 2;
  margin: auto 0;
  padding: clamp(28px, 5vh, 60px) 0;
  max-width: 600px;
}

.auth-shell--login .auth-shell__eyebrow {
  gap: 0;
  font-size: var(--text-xs);
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--color-text-tertiary);
}

.auth-shell--login .auth-shell__line {
  display: none;
}

.auth-shell--login .auth-shell__intro h1 {
  margin: 14px 0 0;
  font-size: clamp(48px, 4.6vw, 68px);
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: 0.02em;
  color: var(--color-text-primary);
}

.auth-shell--login .auth-shell__lead {
  margin-top: var(--space-4);
  max-width: 440px;
  font-size: clamp(15px, 1.25vw, 18px);
  line-height: 1.75;
  color: var(--color-text-secondary);
}

.auth-shell--login .auth-shell__extra {
  margin-top: clamp(24px, 4vh, 40px);
}

.auth-shell--login .auth-shell__panel {
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: auto;
  padding: 20px clamp(24px, 3.2vw, 56px);
  background: transparent;
}

.auth-shell--login .auth-shell__card {
  max-width: 480px;
  margin-block: auto;
  padding: 22px 28px 20px;
  border: 1px solid var(--color-border);
  border-radius: 20px;
  background: var(--color-bg-surface);
  box-shadow: var(--auth-login-card-shadow);
}

.auth-shell--login .auth-shell__mobile-brand {
  display: none;
}

@media (max-width: 1080px) {
  .auth-shell.auth-shell--login {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    grid-template-columns: none;
    grid-template-rows: none;
    background: linear-gradient(160deg, var(--auth-login-bg-start) 0%, var(--auth-login-bg-end) 100%);
  }

  /* 移动端保留品牌信息，改为单列自上而下（Logo 仍位于左上角） */
  .auth-shell--login .auth-shell__story {
    flex: none;
    overflow: visible;
    padding: 22px 20px 4px;
    background: transparent;
    border-right: 0;
  }

  .auth-shell--login .auth-shell__intro {
    margin: 16px 0 0;
    padding: 0;
    max-width: 600px;
  }

  .auth-shell--login .auth-shell__eyebrow {
    font-size: var(--text-2xs);
    letter-spacing: 0.04em;
  }

  .auth-shell--login .auth-shell__intro h1 {
    margin-top: 10px;
    font-size: clamp(36px, 11vw, 48px);
    line-height: 1.08;
  }

  .auth-shell--login .auth-shell__lead {
    margin-top: 10px;
    max-width: 460px;
    font-size: var(--text-sm);
    line-height: 1.65;
  }

  .auth-shell--login .auth-shell__extra {
    margin-top: 16px;
  }

  .auth-shell--login .auth-shell__panel {
    display: block;
    flex: none;
    overflow: visible;
    padding: 12px 16px 32px;
  }

  .auth-shell--login .auth-shell__card {
    max-width: 520px;
    margin: 0 auto;
    padding: 22px 20px 20px;
    border-radius: 18px;
  }

  .auth-shell--login .auth-shell__mobile-brand {
    display: none;
  }
}

@media (max-width: 520px) {
  .auth-shell--login .auth-shell__card {
    padding: 20px 16px 18px;
    border-radius: 16px;
  }
}
</style>