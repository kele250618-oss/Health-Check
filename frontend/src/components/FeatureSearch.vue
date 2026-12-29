<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Close, Search } from '@element-plus/icons-vue'
import { buildFeatureSearchIndex, searchFeatureEntries, type FeatureSearchEntry } from '@/config/featureSearch'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const visible = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
let openedPath = ''
function restoreFocus() {
  if (!visible.value && route.fullPath === openedPath) trigger.value?.focus()
}
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLDivElement | null>(null)
const uid = useId()
const listboxId = `${uid}-listbox`

const indexEntries = computed(() => buildFeatureSearchIndex(router.getRoutes(), auth.role))
const results = computed(() => searchFeatureEntries(indexEntries.value, query.value))
const activeEntry = computed(() => results.value[activeIndex.value] ?? null)
const activeOptionId = computed(() =>
  activeEntry.value ? `${uid}-option-${activeIndex.value}` : undefined,
)
const summary = computed(() =>
  query.value.trim() ? `找到 ${results.value.length} 项` : `可访问功能 ${results.value.length} 项`,
)

function resetSearch() {
  query.value = ''
  activeIndex.value = 0
}

function focusInput() {
  void nextTick(() => {
    inputRef.value?.focus()
  })
}

function openSearch() {
  if (visible.value) {
    focusInput()
    return
  }
  resetSearch()
  openedPath = route.fullPath
  visible.value = true
  focusInput()
}

function closeSearch() {
  if (!visible.value) return
  visible.value = false
  resetSearch()
}

function selectEntry(entry: FeatureSearchEntry) {
  closeSearch()
  void router.push(entry.path)
}

function moveActive(step: number) {
  const count = results.value.length
  if (count === 0) return
  activeIndex.value = (activeIndex.value + step + count) % count
}

function handleInputKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    moveActive(1)
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    moveActive(-1)
    return
  }
  if (event.key === 'Home') {
    event.preventDefault()
    if (results.value.length > 0) activeIndex.value = 0
    return
  }
  if (event.key === 'End') {
    event.preventDefault()
    if (results.value.length > 0) activeIndex.value = results.value.length - 1
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    if (activeEntry.value) selectEntry(activeEntry.value)
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeSearch()
  }
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (visible.value) focusInput()
    else openSearch()
    return
  }
  if (event.key === 'Escape' && visible.value) {
    event.preventDefault()
    closeSearch()
  }
}

watch(query, () => {
  activeIndex.value = 0
  void nextTick(() => {
    if (listRef.value) listRef.value.scrollTop = 0
  })
})

watch(results, (entries) => {
  if (activeIndex.value >= entries.length) {
    activeIndex.value = Math.max(0, entries.length - 1)
  }
})

watch(activeIndex, () => {
  void nextTick(() => {
    const id = activeOptionId.value
    if (!id) return
    const element = document.getElementById(id)
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ block: 'nearest' })
    }
  })
})

watch(visible, (open) => {
  if (!open) resetSearch()
})

watch(
  () => route.fullPath,
  () => {
    if (visible.value) closeSearch()
  },
)

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

<template>
  <div class="feature-search">
    <button
      type="button"
      ref="trigger"
      class="feature-search__trigger topbar__search"
      aria-haspopup="dialog"
      :aria-expanded="visible"
      aria-keyshortcuts="Control+K Meta+K"
      aria-label="搜索功能（Ctrl+K 或 Cmd+K）"
      title="搜索功能（Ctrl+K 或 Cmd+K）"
      @click="openSearch"
    >
      <el-icon aria-hidden="true"><Search /></el-icon>
      <span class="feature-search__trigger-label">搜索功能</span>
      <kbd class="feature-search__trigger-kbd">Ctrl K</kbd>
    </button>

    <el-dialog
      v-model="visible"
      class="feature-search-dialog"
      title="搜索功能"
      width="min(640px, 94vw)"
      :show-close="false"
      :close-on-click-modal="true"
      :close-on-press-escape="false"
      append-to-body
      align-center
      @opened="focusInput"
      @closed="restoreFocus"
    >
      <template #header>
        <div class="feature-search__header">
          <span class="feature-search__header-title">搜索功能</span>
          <button
            type="button"
            class="feature-search__close"
            aria-label="关闭搜索"
            @click="closeSearch"
          >
            <el-icon aria-hidden="true"><Close /></el-icon>
          </button>
        </div>
      </template>

      <div class="feature-search__panel">
        <div class="feature-search__field">
          <el-icon class="feature-search__field-icon" aria-hidden="true"><Search /></el-icon>
          <input
            :id="`${uid}-input`"
            ref="inputRef"
            v-model="query"
            type="text"
            class="feature-search__input"
            role="combobox"
            aria-label="搜索功能"
            aria-autocomplete="list"
            :aria-controls="listboxId"
            :aria-expanded="visible"
            :aria-activedescendant="activeOptionId"
            placeholder="搜索功能或页面，如：改密、成绩登记"
            autocomplete="off"
            spellcheck="false"
            @keydown="handleInputKeydown"
          />
        </div>
        <p class="feature-search__hint">仅搜索功能/页面，不搜索学生、成绩、日志等业务数据。</p>
        <div class="feature-search__summary" aria-live="polite">{{ summary }}</div>
        <div
          :id="listboxId"
          ref="listRef"
          class="feature-search__list"
          role="listbox"
          aria-label="可搜索功能"
        >
          <button
            v-for="(entry, index) in results"
            :id="`${uid}-option-${index}`"
            :key="entry.path"
            type="button"
            class="feature-search__result"
            :class="{ 'is-active': index === activeIndex }"
            role="option"
            :aria-selected="index === activeIndex"
            tabindex="-1"
            :data-path="entry.path"
            @mousedown.prevent
            @mouseenter="activeIndex = index"
            @click="selectEntry(entry)"
          >
            <span class="feature-search__result-main">
              <span class="feature-search__result-title">{{ entry.title }}</span>
              <span v-if="entry.eyebrow" class="feature-search__result-eyebrow">{{ entry.eyebrow }}</span>
            </span>
            <el-icon class="feature-search__result-icon" aria-hidden="true"><ArrowRight /></el-icon>
          </button>
        </div>
        <div v-if="results.length === 0" class="feature-search__empty" role="status">
          <strong>未找到匹配功能</strong>
          <span>试试更短的关键词，或清空搜索浏览可访问页面。</span>
        </div>
        <div class="feature-search__footer" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 跳转</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.feature-search {
  display: inline-flex;
  flex: none;
  position: relative;
}

.feature-search__trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  height: 32px;
  padding: 0 var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color var(--motion-fast),
    color var(--motion-fast),
    background-color var(--motion-fast);
}

.feature-search__trigger:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.feature-search__trigger:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.feature-search__trigger .el-icon {
  flex: none;
  font-size: var(--text-md);
}

.feature-search__trigger-kbd {
  padding: 1px 5px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  line-height: 1.4;
}

:global(.el-dialog.feature-search-dialog) {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 32px);
  padding: 0;
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
}

:global(.feature-search-dialog .el-dialog__header) {
  flex: 0 0 auto;
  padding: 0;
  margin: 0;
}

:global(.feature-search-dialog .el-dialog__body) {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0;
}

.feature-search__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-border-light);
}

.feature-search__header-title {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.feature-search__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
}

.feature-search__close:hover {
  color: var(--color-primary);
  background: var(--color-bg-hover);
}

.feature-search__close:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.feature-search__panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  padding: var(--space-4);
}

.feature-search__field {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 40px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  transition:
    border-color var(--motion-fast),
    box-shadow var(--motion-fast);
}

.feature-search__field:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-focus-ring);
}

.feature-search__field-icon {
  flex: none;
  color: var(--color-text-tertiary);
  font-size: var(--text-md);
}

.feature-search__input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
}

.feature-search__input::placeholder {
  color: var(--color-text-placeholder);
}

.feature-search__hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.feature-search__summary {
  margin-top: -4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.feature-search__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(48vh, 380px);
  overflow-y: auto;
  padding-right: 2px;
}

.feature-search__result {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.feature-search__result:hover {
  background: var(--color-bg-hover);
}

.feature-search__result.is-active {
  background: var(--color-primary-soft);
}

.feature-search__result:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.feature-search__result-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.feature-search__result-title {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.feature-search__result.is-active .feature-search__result-title {
  color: var(--color-primary);
}

.feature-search__result-eyebrow {
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  line-height: 1.4;
}

.feature-search__result-icon {
  flex: none;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

.feature-search__result.is-active .feature-search__result-icon {
  color: var(--color-primary);
}

.feature-search__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  padding: var(--space-5) var(--space-3);
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  text-align: center;
}

.feature-search__empty strong {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: 600;
}

.feature-search__footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border-light);
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
}

.feature-search__footer kbd {
  padding: 1px 4px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
}

@media (max-width: 1100px) {
  .feature-search__trigger {
    width: 32px;
    padding: 0;
    justify-content: center;
    gap: 0;
  }

  .feature-search__trigger-label,
  .feature-search__trigger-kbd {
    display: none;
  }
}

@media (max-width: 640px) {
  .feature-search__header {
    padding: var(--space-3);
  }

  .feature-search__panel {
    padding: var(--space-3);
  }

  .feature-search__field {
    height: 38px;
  }
}
</style>
