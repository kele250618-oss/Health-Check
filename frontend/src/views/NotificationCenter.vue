<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Check, Pointer, Setting } from '@element-plus/icons-vue'
import NotificationPreferencesDialog from '@/components/NotificationPreferencesDialog.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
  NOTIFICATION_TYPE_LABELS,
  queryNotifications,
  restoreNotification,
  type NotificationItem,
} from '@/api/notification'
import { formatDateTime } from '@/utils/format'
import { readStringQuery, useRouteQuery } from '@/utils/queryState'

/**
 * 通知中心（EXAM-04 站内部分）：三角色共用。
 * 分页、类型与未读筛选都由服务端完成；标记未读后重新加载当前页，保持列表与筛选一致。
 */
const router = useRouter()
const routeQuery = useRouteQuery()
const PAGE_SIZES = [10, 20, 50]
const typeOptions = Object.entries(NOTIFICATION_TYPE_LABELS).map(([value, label]) => ({ value, label }))
const TAB_VALUES = ['all', 'unread', 'archived'] as const
type NotificationTab = (typeof TAB_VALUES)[number]
const TYPE_VALUES: readonly string[] = typeOptions.map((option) => option.value)

const loading = ref(true)
const error = ref('')
const items = ref<NotificationItem[]>([])
const unreadCount = ref(0)
const total = ref(0)
const page = ref(1)
const size = ref(10)
const activeTab = ref<NotificationTab>(readStringQuery(routeQuery.query.value, 'tab', TAB_VALUES, 'all'))
const typeFilter = ref(readStringQuery(routeQuery.query.value, 'type', TYPE_VALUES, ''))
const markingAll = ref(false)
const pendingUnreadIds = ref<number[]>([])
const pendingDeleteIds = ref<number[]>([])
const pendingRestoreIds = ref<number[]>([])
const preferencesVisible = ref(false)
let loadSeq = 0

const typeLabel = (type: string) => NOTIFICATION_TYPE_LABELS[type] ?? type
const isArchived = computed(() => activeTab.value === 'archived')
const hasFilters = computed(() =>
  activeTab.value === 'unread' || activeTab.value === 'archived' || typeFilter.value.length > 0)
const pagerVisible = computed(() => total.value > size.value)

function isInternalLink(link: string | null | undefined): link is string {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
}

function isPendingUnread(id: number) {
  return pendingUnreadIds.value.includes(id)
}

function isPendingDelete(id: number) {
  return pendingDeleteIds.value.includes(id)
}

function isPendingRestore(id: number) {
  return pendingRestoreIds.value.includes(id)
}

function queryParams() {
  const params = {
    page: page.value,
    size: size.value,
    type: typeFilter.value || null,
    unreadOnly: activeTab.value === 'unread',
  }
  return activeTab.value === 'archived' ? { ...params, archivedOnly: true } : params
}

async function load() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    let result = await queryNotifications(queryParams())
    if (seq !== loadSeq) return

    // 列表数据变少（例如在未读页签执行全部已读）后，页码可能越界：回退到最后一页或第 1 页。
    if (result.items.length === 0 && page.value > 1) {
      const maxPage = result.total > 0
        ? Math.max(1, Math.ceil(result.total / (result.size || size.value)))
        : 1
      if (maxPage !== page.value) {
        page.value = maxPage
        result = await queryNotifications(queryParams())
        if (seq !== loadSeq) return
      }
    }

    items.value = result.items
    total.value = result.total
    unreadCount.value = result.unreadCount
    if (result.page && result.page !== page.value) page.value = result.page
    if (result.size && result.size !== size.value) size.value = result.size
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '通知加载失败，请稍后重试'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch([activeTab, typeFilter], ([tab, type]) => {
  page.value = 1
  // 写入 URL 便于刷新/前进后退/分享保持当前页签与类型；默认值会从 URL 中省略
  void routeQuery.replace({ tab, type }, { tab: 'all', type: '' })
  void load()
})

// 浏览器前进/后退或外部链接改变 query 时，把白名单内的值同步回页面状态（不匹配则保持默认）
watch(routeQuery.query, (query) => {
  const tab = readStringQuery(query, 'tab', TAB_VALUES, 'all')
  const type = readStringQuery(query, 'type', TYPE_VALUES, '')
  if (tab !== activeTab.value) activeTab.value = tab
  if (type !== typeFilter.value) typeFilter.value = type
})

async function open(item: NotificationItem) {
  if (isArchived.value) return
  if (!item.read) {
    try {
      const updated = await markNotificationRead(item.id)
      item.read = true
      item.readAt = updated.readAt
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    } catch {
      // 已读失败不阻断跳转（下次回到本页会刷新状态）
    }
  }
  if (isInternalLink(item.link)) {
    await router.push(item.link)
  }
}

async function markUnread(item: NotificationItem) {
  if (!item.read || isPendingUnread(item.id)) return
  pendingUnreadIds.value = [...pendingUnreadIds.value, item.id]
  try {
    const updated = await markNotificationUnread(item.id)
    item.read = false
    item.readAt = updated.readAt ?? null
    unreadCount.value = unreadCount.value + 1
    await load()
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '标记未读失败，请稍后重试')
  } finally {
    pendingUnreadIds.value = pendingUnreadIds.value.filter((id) => id !== item.id)
  }
}

async function removeNotification(item: NotificationItem) {
  if (isPendingDelete(item.id) || isPendingUnread(item.id)) return
  try {
    await ElMessageBox.confirm(
      `删除后通知会移入「已归档」，可在已归档页签恢复。确认删除《${item.title}》？`,
      '删除通知',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  pendingDeleteIds.value = [...pendingDeleteIds.value, item.id]
  try {
    await deleteNotification(item.id)
    if (!item.read) unreadCount.value = Math.max(0, unreadCount.value - 1)
    ElMessage.success('通知已删除')
    await load()
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '删除失败，请稍后重试')
  } finally {
    pendingDeleteIds.value = pendingDeleteIds.value.filter((id) => id !== item.id)
  }
}

async function restore(item: NotificationItem) {
  if (isPendingRestore(item.id)) return
  pendingRestoreIds.value = [...pendingRestoreIds.value, item.id]
  try {
    await restoreNotification(item.id)
    ElMessage.success('通知已恢复')
    await load()
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '恢复失败，请稍后重试')
  } finally {
    pendingRestoreIds.value = pendingRestoreIds.value.filter((id) => id !== item.id)
  }
}

async function markAll() {
  if (markingAll.value || unreadCount.value === 0 || isArchived.value) return
  markingAll.value = true
  try {
    const result = await markAllNotificationsRead()
    items.value = items.value.map((item) => ({ ...item, read: true }))
    unreadCount.value = 0
    ElMessage.success(`已标记 ${result.marked} 条通知为已读`)
    if (activeTab.value === 'unread') {
      await load()
    }
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '全部已读失败，请稍后重试')
  } finally {
    markingAll.value = false
  }
}

function handlePageChange(nextPage: number) {
  page.value = nextPage
  void load()
}

function handleSizeChange(nextSize: number) {
  size.value = nextSize
  page.value = 1
  void load()
}

function clearFilters() {
  activeTab.value = 'all'
  typeFilter.value = ''
  page.value = 1
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="站内消息"
      title="通知中心"
      description="成绩发布、免测审核、补测安排等事件的站内提醒；仅本人可见，删除后可归档并恢复，外部短信 / 微信渠道未启用。"
    >
      <template #actions>
        <el-button :icon="Setting" @click="preferencesVisible = true">通知偏好</el-button>
        <el-button
          class="mark-all"
          :icon="Check"
          :disabled="unreadCount === 0 || activeTab === 'archived'"
          :loading="markingAll"
          @click="markAll"
        >
          全部已读{{ unreadCount > 0 ? `（${unreadCount}）` : '' }}
        </el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded filter-card" aria-label="通知筛选">
      <div class="filter-card__row">
        <el-tabs v-model="activeTab" class="filter-tabs" aria-label="按状态筛选通知">
          <el-tab-pane label="全部" name="all" />
          <el-tab-pane name="unread">
            <template #label>
              <span>未读（{{ unreadCount }}）</span>
            </template>
          </el-tab-pane>
          <el-tab-pane label="已归档" name="archived" />
        </el-tabs>
        <div class="filter-field">
          <label class="filter-field__label" for="notification-type-filter">通知类型</label>
          <el-select
            id="notification-type-filter"
            v-model="typeFilter"
            class="filter-field__select"
            aria-label="通知类型"
          >
            <el-option label="全部类型" value="" />
            <el-option
              v-for="option in typeOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </div>
      </div>
    </section>

    <StatePanel
      v-if="loading"
      type="loading"
      title="正在加载通知"
      description="正在读取当前筛选下的通知与未读数。"
    />
    <StatePanel
      v-else-if="error"
      type="error"
      title="通知加载失败"
      :description="error"
      @retry="load"
    />
    <StatePanel
      v-else-if="items.length === 0 && !hasFilters"
      type="empty"
      title="暂无通知"
      description="成绩发布、免测审核结果与补测安排会在这里提醒你。"
    />
    <StatePanel
      v-else-if="items.length === 0 && activeTab === 'archived' && typeFilter.length === 0"
      type="empty"
      title="暂无归档通知"
      description="删除的通知会保留在这里，可随时恢复；公告撤回的通知不在此列。"
    />
    <StatePanel
      v-else-if="items.length === 0 && hasFilters"
      type="empty"
      title="当前筛选下没有通知"
      description="可以清除筛选，查看全部通知。"
    >
      <el-button type="primary" plain @click="clearFilters">清除筛选</el-button>
    </StatePanel>

    <section v-else class="hc-card hc-card--padded list-card">
      <div class="list-card__head">
        <div class="list-card__counts">
          <span class="list-card__title">共 {{ total }} 条</span>
          <span class="list-card__unread">未读 {{ unreadCount }} 条（全部通知）</span>
        </div>
      </div>
      <ul class="notice-list" aria-label="站内通知列表">
        <li v-for="item in items" :key="item.id" class="notice-row">
          <button
            type="button"
            class="notice"
            :class="{ 'notice--unread': !item.read, 'notice--link': !isArchived && isInternalLink(item.link) }"
            :aria-label="`${item.read ? '已读' : '未读'}通知：${item.title}`"
            :disabled="isArchived || isPendingUnread(item.id) || isPendingDelete(item.id) || isPendingRestore(item.id)"
            @click="open(item)"
          >
            <span class="notice__dot" aria-hidden="true"></span>
            <span class="notice__body">
              <span class="notice__meta">
                <el-tag size="small" effect="plain" class="notice__type">{{ typeLabel(item.type) }}</el-tag>
                <strong class="notice__title">{{ item.title }}</strong>
                <time class="notice__time">{{ formatDateTime(item.createdAt) }}</time>
              </span>
              <span v-if="item.content" class="notice__content">{{ item.content }}</span>
              <span v-if="!isArchived && isInternalLink(item.link)" class="notice__go">
                <el-icon><Pointer /></el-icon>
                前往查看
              </span>
            </span>
          </button>
          <div class="notice-actions">
            <template v-if="isArchived">
              <button
                type="button"
                class="notice__restore-action"
                :disabled="isPendingRestore(item.id)"
                :aria-label="`恢复通知：${item.title}`"
                @click.stop="restore(item)"
              >
                恢复
              </button>
            </template>
            <template v-else>
              <button
                v-if="item.read"
                type="button"
                class="notice__unread-action"
                :disabled="isPendingUnread(item.id) || isPendingDelete(item.id)"
                :aria-label="`将「${item.title}」标记为未读`"
                @click.stop="markUnread(item)"
              >
                标记未读
              </button>
              <button
                type="button"
                class="notice__delete-action"
                :disabled="isPendingDelete(item.id) || isPendingUnread(item.id)"
                :aria-label="`删除通知：${item.title}`"
                @click.stop="removeNotification(item)"
              >
                删除
              </button>
            </template>
          </div>
        </li>
      </ul>
      <div v-if="pagerVisible" class="pagination-bar">
        <el-pagination
          :current-page="page"
          :page-size="size"
          :page-sizes="PAGE_SIZES"
          :total="total"
          background
          layout="total, sizes, prev, pager, next"
          @current-change="handlePageChange"
          @size-change="handleSizeChange"
        />
      </div>
    </section>

    <NotificationPreferencesDialog v-model="preferencesVisible" />
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.mark-all {
  flex-shrink: 0;
}

.filter-card__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.filter-tabs {
  flex: 1;
  min-width: 220px;
}

.filter-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.filter-tabs :deep(.el-tabs__content) {
  display: none;
}

.filter-field {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.filter-field__label {
  flex-shrink: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.filter-field__select {
  width: 160px;
  max-width: 100%;
}

.list-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

.list-card__counts {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.list-card__title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.list-card__unread {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.notice-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.notice-list li + li {
  border-top: 1px solid var(--color-border-light);
}

.notice-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  flex: 1;
  min-width: 0;
  padding: 10px 8px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: default;
  font: inherit;
}

.notice--link {
  cursor: pointer;
}

.notice--link:hover {
  background: var(--color-bg-subtle);
  border-radius: var(--radius-md);
}

.notice:disabled {
  cursor: not-allowed;
}

.notice__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--color-border-strong);
}

.notice--unread .notice__dot {
  background: var(--color-primary);
}

.notice__body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.notice__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.notice__type {
  flex-shrink: 0;
}

.notice__title {
  min-width: 0;
  max-width: 100%;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.notice--unread .notice__title {
  font-weight: 600;
}

.notice__time {
  margin-left: auto;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.notice__content {
  font-size: var(--text-sm);
  line-height: 1.6;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.notice__go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-primary);
}

.notice-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
}

.notice__unread-action,
.notice__delete-action,
.notice__restore-action {
  flex-shrink: 0;
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  cursor: pointer;
  white-space: nowrap;
}

.notice__unread-action:hover:not(:disabled) {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.notice__delete-action {
  color: var(--color-danger);
}

.notice__delete-action:hover:not(:disabled) {
  border-color: var(--color-danger);
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.notice__restore-action {
  color: var(--color-primary);
}

.notice__restore-action:hover:not(:disabled) {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.notice__unread-action:disabled,
.notice__delete-action:disabled,
.notice__restore-action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  max-width: 100%;
  margin-top: 16px;
  overflow-x: auto;
}

.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}

@media (max-width: 640px) {
  .filter-card__row {
    align-items: stretch;
  }

  .filter-tabs {
    flex-basis: 100%;
    min-width: 0;
  }

  .filter-field {
    width: 100%;
  }

  .filter-field__select {
    flex: 1;
    width: auto;
  }

  .list-card__head {
    align-items: flex-start;
  }

  .notice {
    padding: 10px 4px;
  }

  .notice-actions {
    flex-direction: column;
    align-items: flex-end;
  }
}
</style>
