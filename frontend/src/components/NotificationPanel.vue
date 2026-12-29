<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, Bell, Check, CircleCheck, Clock, Close } from '@element-plus/icons-vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATION_TYPE_LABELS,
  type NotificationItem,
} from '@/api/notification'
import { formatDateTimeSeconds, formatRelativeTime } from '@/utils/format'

/**
 * 公告中心弹层与公告详情（EXAM-04 交互升级，N1～N9）。
 * 列表每次打开重新拉取；详情打开不自动已读；已读操作通过 unread-change 同步到顶栏。
 */
const props = defineProps<{
  visible: boolean
  unreadCount: number
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'unread-change', value: number): void
  (e: 'open-all'): void
}>()

const router = useRouter()
const panelVisible = computed({
  get: () => props.visible,
  set: (value: boolean) => emit('update:visible', value),
})
const detailVisible = ref(false)
const items = ref<NotificationItem[]>([])
const selected = ref<NotificationItem | null>(null)
const localUnread = ref(Math.max(0, props.unreadCount))
const loading = ref(false)
const error = ref('')
const markingAll = ref(false)
const markingRead = ref(false)
const panelCloseRef = ref<HTMLButtonElement | null>(null)
const detailCloseRef = ref<HTMLButtonElement | null>(null)
const detailActionsRef = ref<HTMLDivElement | null>(null)
let loadSeq = 0

const markAllDisabled = computed(
  () => localUnread.value === 0 || loading.value || !!error.value || markingAll.value,
)
const detailReadClass = computed(() => (selected.value?.read ? 'is-read' : 'is-unread'))
const selectedTypeLabel = computed(() => {
  const type = selected.value?.type
  if (!type) return '—'
  return NOTIFICATION_TYPE_LABELS[type] ?? type
})
const detailTime = computed(() => {
  const value = selected.value?.createdAt
  if (!value) return '—'
  const relative = formatRelativeTime(value)
  const absolute = formatDateTimeSeconds(value)
  return relative === '—' && absolute === '—' ? '—' : `${relative} · ${absolute}`
})
const detailContent = computed(() => {
  const content = selected.value?.content
  return content && content.trim() ? content : '暂无详细内容'
})
const canOpenLink = computed(
  () => !!selected.value?.read && isInternalLink(selected.value?.link),
)

function isInternalLink(link: string | null | undefined): link is string {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
}

function updateUnread(value: number) {
  const next = Math.max(0, value)
  localUnread.value = next
  emit('unread-change', next)
}

watch(
  () => props.unreadCount,
  (value) => {
    localUnread.value = Math.max(0, value)
  },
)

watch(
  () => props.visible,
  (open) => {
    if (open) {
      detailVisible.value = false
      selected.value = null
      void load()
    } else {
      loadSeq += 1
      loading.value = false
      detailVisible.value = false
      selected.value = null
    }
  },
  { immediate: true },
)

async function load() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  items.value = []
  detailVisible.value = false
  selected.value = null
  try {
    const page = await listNotifications(50)
    if (seq !== loadSeq) return
    items.value = page.items
    updateUnread(page.unreadCount)
  } catch (ex) {
    if (seq !== loadSeq) return
    error.value = ex instanceof Error ? ex.message : '公告加载失败，请稍后重试'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function openDetail(item: NotificationItem) {
  selected.value = item
  detailVisible.value = true
}

function closeDetail() {
  detailVisible.value = false
}

function closePanel() {
  panelVisible.value = false
}

function showAllNotifications() {
  panelVisible.value = false
  emit('open-all')
}

function mergeRead(source: NotificationItem, updated: NotificationItem): NotificationItem {
  return {
    ...source,
    ...updated,
    read: true,
    readAt: updated.readAt ?? source.readAt ?? new Date().toISOString(),
  }
}

function applyReadUpdate(source: NotificationItem, updated: NotificationItem) {
  const next = mergeRead(source, updated)
  items.value = items.value.map((item) => (item.id === next.id ? next : item))
  if (selected.value?.id === next.id) selected.value = next
  updateUnread(Math.max(0, localUnread.value - 1))
}

async function markSelectedRead() {
  const current = selected.value
  if (!current || current.read || markingRead.value) return
  markingRead.value = true
  try {
    const updated = await markNotificationRead(current.id)
    applyReadUpdate(current, updated)
    await nextTick()
    const nextAction = detailActionsRef.value?.querySelector<HTMLButtonElement>('button:not([disabled])')
    const focusTarget = nextAction ?? detailCloseRef.value
    focusTarget?.focus()
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '标记已读失败，请稍后重试')
  } finally {
    markingRead.value = false
  }
}

async function markAll() {
  if (markingAll.value || localUnread.value === 0 || loading.value || error.value) return
  markingAll.value = true
  try {
    const result = await markAllNotificationsRead()
    const now = new Date().toISOString()
    items.value = items.value.map((item) =>
      item.read ? item : { ...item, read: true, readAt: item.readAt ?? now },
    )
    if (selected.value && !selected.value.read) {
      selected.value = { ...selected.value, read: true, readAt: selected.value.readAt ?? now }
    }
    updateUnread(0)
    ElMessage.success(`已标记 ${result.marked} 条通知为已读`)
    await nextTick()
    if (detailVisible.value) detailCloseRef.value?.focus()
    else panelCloseRef.value?.focus()
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '全部已读失败，请稍后重试')
  } finally {
    markingAll.value = false
  }
}

async function goLink() {
  const current = selected.value
  const link = current?.link
  if (!current || !isInternalLink(link)) return
  if (!current.read) {
    if (markingRead.value) return
    markingRead.value = true
    try {
      const updated = await markNotificationRead(current.id)
      applyReadUpdate(current, updated)
    } catch (ex) {
      ElMessage.error(ex instanceof Error ? ex.message : '标记已读失败，请稍后重试')
      return
    } finally {
      markingRead.value = false
    }
  }
  detailVisible.value = false
  panelVisible.value = false
  await router.push(link)
}
</script>

<template>
  <div class="notification-panel">
    <el-dialog
      v-model="panelVisible"
      class="notice-panel-dialog"
      title="公告"
      width="600px"
      :show-close="false"
      :append-to-body="false"
      align-center
    >
      <template #header>
        <header class="notice-head">
          <div class="notice-head__brand">
            <span class="notice-head__icon" aria-hidden="true">
              <el-icon><Bell /></el-icon>
            </span>
            <div class="notice-head__copy">
              <h2 class="notice-head__title">公告</h2>
              <p class="notice-head__sub">{{ localUnread }} 未读</p>
            </div>
          </div>
          <div class="notice-head__actions">
            <el-button
              text
              class="notice-head__mark-all"
              :loading="markingAll"
              :disabled="markAllDisabled"
              @click="markAll"
            >
              全部已读
            </el-button>
            <button
              ref="panelCloseRef"
              type="button"
              class="icon-btn"
              aria-label="关闭公告"
              @click="closePanel"
            >
              <el-icon><Close /></el-icon>
            </button>
          </div>
        </header>
      </template>

      <div class="notice-panel__body">
        <div v-if="loading || !!error || items.length === 0" class="notice-panel__state">
          <StatePanel v-if="loading" type="loading" compact />
          <StatePanel
            v-else-if="error"
            type="error"
            compact
            title="公告加载失败"
            :description="error"
            @retry="load"
          />
          <StatePanel
            v-else
            type="empty"
            compact
            title="暂无公告"
            description="新的公告和通知会出现在这里。"
          />
        </div>
        <ul v-else class="notice-list" aria-label="公告列表">
          <li v-for="item in items" :key="item.id">
            <button
              type="button"
              class="notice-row"
              :class="{ 'notice-row--unread': !item.read }"
              :aria-label="`${item.read ? '已读' : '未读'}公告：${item.title}`"
              @click="openDetail(item)"
            >
              <span
                class="notice-row__icon"
                :class="item.read ? 'is-read' : 'is-unread'"
                aria-hidden="true"
              >
                <el-icon><component :is="item.read ? CircleCheck : Bell" /></el-icon>
              </span>
              <span class="notice-row__main">
                <span class="notice-row__title">{{ item.title }}</span>
                <span class="notice-row__meta">
                  <time
                    :datetime="item.createdAt"
                    :title="formatDateTimeSeconds(item.createdAt)"
                  >{{ formatRelativeTime(item.createdAt) }}</time>
                  <span v-if="!item.read" class="unread-pill">未读</span>
                </span>
              </span>
              <el-icon class="notice-row__arrow" aria-hidden="true"><ArrowRight /></el-icon>
            </button>
          </li>
        </ul>
      </div>

      <template #footer>
        <div class="notice-foot">
          <button type="button" class="notice-foot__link" @click="showAllNotifications">
            查看全部通知
          </button>
        </div>
      </template>
    </el-dialog>

    <el-dialog
      v-model="detailVisible"
      class="notice-detail-dialog"
      title="公告详情"
      width="540px"
      :show-close="false"
      :append-to-body="false"
      align-center
    >
      <template #header>
        <header class="detail-head">
          <div class="detail-head__state">
            <span class="detail-head__icon" :class="detailReadClass" aria-hidden="true">
              <el-icon><component :is="selected?.read ? CircleCheck : Bell" /></el-icon>
            </span>
            <span class="state-pill" :class="detailReadClass">{{ selected?.read ? '已读' : '未读' }}</span>
          </div>
          <button
            ref="detailCloseRef"
            type="button"
            class="icon-btn"
            aria-label="关闭公告"
            @click="closeDetail"
          >
            <el-icon><Close /></el-icon>
          </button>
        </header>
      </template>

      <div v-if="selected" class="notice-detail">
        <h2 class="notice-detail__title">{{ selected.title }}</h2>
        <p class="notice-detail__time">
          <el-icon aria-hidden="true"><Clock /></el-icon>
          <span>{{ detailTime }}</span>
        </p>
        <p class="notice-detail__type">类型：{{ selectedTypeLabel }}</p>
        <div class="notice-detail__divider" aria-hidden="true"></div>
        <div class="notice-detail__content">{{ detailContent }}</div>
      </div>

      <template #footer>
        <div ref="detailActionsRef" class="notice-detail__actions">
          <el-button
            v-if="selected && !selected.read"
            type="primary"
            :icon="Check"
            :loading="markingRead"
            :disabled="markingRead"
            @click="markSelectedRead"
          >
            标记已读
          </el-button>
          <el-button v-else-if="canOpenLink" plain @click="goLink">前往查看</el-button>
          <el-button v-else disabled>已读</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.notification-panel :deep(.notice-panel-dialog),
.notification-panel :deep(.notice-detail-dialog) {
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 32px);
  max-height: 72vh;
  padding: 0;
  overflow: hidden;
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
}

.notification-panel :deep(.notice-panel-dialog .el-dialog__header),
.notification-panel :deep(.notice-detail-dialog .el-dialog__header) {
  flex: 0 0 auto;
  padding: 0;
  margin: 0;
}

.notification-panel :deep(.notice-panel-dialog .el-dialog__body),
.notification-panel :deep(.notice-detail-dialog .el-dialog__body) {
  flex: 1 1 auto;
  min-height: 0;
  padding: 0;
  overflow-y: auto;
}

.notification-panel :deep(.notice-panel-dialog .el-dialog__footer),
.notification-panel :deep(.notice-detail-dialog .el-dialog__footer) {
  flex: 0 0 auto;
  padding: 0;
}

.notice-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5) var(--space-3);
  border-bottom: 1px solid var(--color-border-light);
}

.notice-head__brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.notice-head__icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: 18px;
}

.notice-head__copy {
  min-width: 0;
}

.notice-head__title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.3;
}

.notice-head__sub {
  margin: 2px 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.notice-head__actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-2);
}

.notice-head__mark-all {
  color: var(--color-primary);
  font-weight: 500;
}

.notice-head__mark-all:hover:not(.is-disabled) {
  color: var(--color-primary-hover);
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: background-color var(--motion-fast), color var(--motion-fast), border-color var(--motion-fast);
}

.icon-btn:hover {
  border-color: var(--color-border);
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.notice-panel__body {
  min-height: 0;
}

.notice-panel__state {
  padding: var(--space-4);
}

.notice-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.notice-list > li + li {
  border-top: 1px solid var(--color-border-light);
}

.notice-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 64px;
  padding: var(--space-3) var(--space-5);
  border: 0;
  border-left: 2px solid transparent;
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--motion-fast);
}

.notice-row:hover {
  background: var(--color-bg-hover);
}

.notice-row:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.notice-row--unread {
  border-left-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.notice-row__icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  font-size: 16px;
}

.notice-row__icon.is-unread {
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.notice-row__icon.is-read {
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
}

.notice-row__main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.notice-row__title {
  overflow: hidden;
  color: var(--color-text-primary);
  font-size: var(--text-base);
  font-weight: 500;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notice-row--unread .notice-row__title {
  font-weight: 600;
}

.notice-row__meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.unread-pill,
.state-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 18px;
  padding: 0 6px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.unread-pill {
  height: 17px;
}

.notice-row__arrow {
  flex: 0 0 auto;
  color: var(--color-text-tertiary);
  font-size: 16px;
}

.notice-row--unread .notice-row__arrow {
  color: var(--color-primary);
}

.notice-foot {
  display: flex;
  justify-content: center;
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-surface);
}

.notice-foot__link {
  padding: 2px var(--space-1);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: color var(--motion-fast);
}

.notice-foot__link:hover {
  color: var(--color-primary-hover);
  text-decoration: underline;
}

.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5) var(--space-2);
}

.detail-head__state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.detail-head__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  font-size: 16px;
}

.detail-head__icon.is-unread {
  border: 1px solid var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.detail-head__icon.is-read {
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
}

.state-pill.is-read {
  border-color: var(--color-border);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
}

.notice-detail {
  padding: var(--space-2) var(--space-5) var(--space-4);
}

.notice-detail__title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-lg);
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.notice-detail__time {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin: var(--space-2) 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.notice-detail__type {
  margin: var(--space-1) 0 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.notice-detail__divider {
  height: 1px;
  margin: var(--space-4) 0;
  background: var(--color-border);
}

.notice-detail__content {
  padding: var(--space-3) var(--space-4);
  border-left: 2px solid var(--color-primary);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-base);
  line-height: 1.75;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.notice-detail__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-5) var(--space-4);
}

@media (max-width: 768px) {
  .notice-head,
  .detail-head,
  .notice-foot {
    padding-right: var(--space-4);
    padding-left: var(--space-4);
  }

  .notice-row {
    padding-right: var(--space-4);
    padding-left: var(--space-4);
  }

  .notice-detail,
  .notice-detail__actions {
    padding-right: var(--space-4);
    padding-left: var(--space-4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .icon-btn,
  .notice-row,
  .notice-foot__link {
    transition: none;
  }
}
</style>
