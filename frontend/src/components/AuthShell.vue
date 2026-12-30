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
  }>(),
  { titleId: '', lead: '', cardSize: 'md' },
)

const { resolvedTheme } = useTheme()
</script>

<template>
  <main class="auth-shell" :aria-labelledby="titleId || undefined">
    <section class="auth-shell__story">
      <header class="auth-shell__top">
        <AppLogo :light="resolvedTheme === 'dark'" />
        <DemoBadge small text="演示规则 · 模拟数据" />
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
/* 公开认证页统一外壳：左侧系统说明、右侧表单卡片；纯色分隔，无渐变与装饰光斑。 */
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
</style>