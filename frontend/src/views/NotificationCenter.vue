<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Check, Pointer } from '@element-plus/icons-vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATION_TYPE_LABELS,
  type NotificationItem,
} from '@/api/notification'
import { formatDateTime } from '@/utils/format'

/**
 * 通知中心（EXAM-04 站内部分）：三角色共用。
 * 点击未读通知即标记已读；带 link 的通知跳转目标页；「全部已读」一键清零角标。
 */
const router = useRouter()
const loading = ref(true)
const error = ref('')
const items = ref<NotificationItem[]>([])
const unreadCount = ref(0)
const markingAll = ref(false)

const typeLabel = (type: string) => NOTIFICATION_TYPE_LABELS[type] ?? type

const listTitle = computed(() => `最近通知（${items.value.length} 条）`)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const page = await listNotifications(50)
    items.value = page.items
    unreadCount.value = page.unreadCount
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '通知加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

async function open(item: NotificationItem) {
  if (!item.read) {
    try {
      await markNotificationRead(item.id)
      item.read = true
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    } catch {
      // 已读失败不阻断跳转（下次回到本页会刷新状态）
    }
  }
  if (item.link) {
    await router.push(item.link)
  }
}

async function markAll() {
  if (markingAll.value || unreadCount.value === 0) return
  markingAll.value = true
  try {
    const result = await markAllNotificationsRead()
    items.value = items.value.map((item) => ({ ...item, read: true }))
    unreadCount.value = 0
    ElMessage.success(`已标记 ${result.marked} 条通知为已读`)
  } catch (ex) {
    ElMessage.error(ex instanceof Error ? ex.message : '全部已读失败，请稍后重试')
  } finally {
    markingAll.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <div class="eyebrow"><span class="eyebrow__line"></span>站内消息</div>
        <h1>通知中心</h1>
        <p class="page-head__sub">
          成绩发布、免测审核、补测安排等事件的站内提醒；仅本人可见，外部短信 / 微信渠道未启用。
        </p>
      </div>
      <el-button
        class="mark-all"
        :icon="Check"
        :disabled="unreadCount === 0"
        :loading="markingAll"
        @click="markAll"
      >
        全部已读{{ unreadCount > 0 ? `（${unreadCount}）` : '' }}
      </el-button>
    </header>

    <StatePanel
      v-if="loading"
      type="loading"
      title="正在加载通知"
      description="正在读取最近 50 条站内通知与未读数。"
    />
    <StatePanel
      v-else-if="error"
      type="error"
      title="通知加载失败"
      :description="error"
      @retry="load"
    />
    <StatePanel
      v-else-if="items.length === 0"
      type="empty"
      title="暂无通知"
      description="成绩发布、免测审核结果与补测安排会在这里提醒你。"
    />

    <section v-else class="hc-card hc-card--padded list-card">
      <div class="list-card__head">
        <span class="list-card__title">{{ listTitle }}</span>
        <span class="list-card__unread">未读 {{ unreadCount }}</span>
      </div>
      <ul class="notice-list" aria-label="站内通知列表">
        <li v-for="item in items" :key="item.id">
          <button
            type="button"
            class="notice"
            :class="{ 'notice--unread': !item.read, 'notice--link': !!item.link }"
            :aria-label="`${item.read ? '已读' : '未读'}通知：${item.title}`"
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
              <span v-if="item.link" class="notice__go">
                <el-icon><Pointer /></el-icon>
                前往查看
              </span>
            </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.page-head h1 {
  margin: 2px 0 0;
  font-size: var(--text-xl);
  font-weight: 600;
}

.page-head__sub {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  max-width: 560px;
}

.mark-all {
  flex-shrink: 0;
}

.list-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border);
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

.notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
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
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-primary);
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
</style>
