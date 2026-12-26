<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import { ApiError } from '@/api/http'
import { grantConsent, listConsents, withdrawConsent } from '@/api/growth'
import type { ConsentView } from '@/api/growth'
import { formatDateTime } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const error = ref('')
const consents = ref<ConsentView[]>([])
const acting = ref('')

const WITHDRAW_NOTICE: Record<string, string> = {
  PROFILE: '撤回后：画像、周报与相关接口立即不可用；待教师复核的周报会自动撤回，已通过的周报不再展示解释内容。',
  TRAINING: '撤回后：当前执行中的训练计划会立即冻结（保留历史记录，但不能再打卡或调整）；需要重新授权并重新生成计划。',
  NUTRITION: '撤回后：饮食营养参考（外出就餐组合、食物营养库浏览与自由查询、食堂选餐）不可用；此前记录的当餐选择仍保留在库中。',
  LOCATION: '撤回后：附近运动场所周边搜索立即不可用；系统不保存实时定位坐标，历史场所缓存不受影响。',
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    consents.value = await listConsents()
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '授权状态加载失败'
  } finally {
    loading.value = false
  }
}

async function onGrant(item: ConsentView) {
  acting.value = item.purpose
  try {
    await grantConsent(item.purpose, item.version || 'v1')
    ElMessage.success(`已开启「${item.label}」用途授权`)
    await load()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '授权失败，请稍后重试')
  } finally {
    acting.value = ''
  }
}

async function onWithdraw(item: ConsentView) {
  try {
    await ElMessageBox.confirm(WITHDRAW_NOTICE[item.purpose] || '撤回后相关功能将不可用，可随时重新授权。', `撤回「${item.label}」授权`, {
      confirmButtonText: '确认撤回',
      cancelButtonText: '暂不撤回',
      type: 'warning',
    })
  } catch {
    return
  }
  acting.value = item.purpose
  try {
    await withdrawConsent(item.purpose)
    ElMessage.success(`已撤回「${item.label}」授权`)
    await load()
  } catch (e) {
    ElMessage.error(e instanceof ApiError ? e.message : '撤回失败，请稍后重试')
  } finally {
    acting.value = ''
  }
}

function statusTag(item: ConsentView): { type: 'success' | 'warning' | 'info'; text: string } {
  if (item.status === 'ACTIVE') return { type: 'success', text: '已授权' }
  if (item.status === 'WITHDRAWN') return { type: 'warning', text: '已撤回' }
  return { type: 'info', text: '未授权' }
}

onMounted(load)
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="学生端 · 综合提升"
      title="授权设置"
      description="综合提升功能按用途单独授权：你可以只开启其中一项，也可以随时撤回。授权、撤回都会记录操作日志，页面只展示授权后的必要数据。"
    >
      <template #actions>
        <el-button plain :icon="ArrowLeft" @click="router.push('/student/growth')">返回工作台</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在读取授权状态" />
    <StatePanel v-else-if="error" type="error" title="授权状态加载失败" :description="error" @retry="load" />

    <div v-else class="consent-grid">
      <article v-for="item in consents" :key="item.purpose" class="hc-card hc-card--padded consent-card">
        <div class="consent-card__head">
          <div>
            <div class="consent-card__code">{{ item.purpose }}</div>
            <h2>{{ item.label }}</h2>
          </div>
          <el-tag :type="statusTag(item).type" size="small" effect="light">{{ statusTag(item).text }}</el-tag>
        </div>
        <p class="consent-card__desc">{{ item.description }}</p>
        <dl class="consent-card__meta">
          <div><dt>授权版本</dt><dd>{{ item.version || 'v1' }}</dd></div>
          <div><dt>最近授权</dt><dd>{{ formatDateTime(item.grantedAt) }}</dd></div>
          <div><dt>最近撤回</dt><dd>{{ formatDateTime(item.withdrawnAt) }}</dd></div>
        </dl>
        <p v-if="item.status === 'ACTIVE'" class="consent-card__tip">{{ WITHDRAW_NOTICE[item.purpose] }}</p>
        <div class="consent-card__actions">
          <el-button
            v-if="item.status !== 'ACTIVE'"
            type="primary"
            :loading="acting === item.purpose"
            @click="onGrant(item)"
          >
            {{ item.status === 'WITHDRAWN' ? '重新授权' : '开启授权' }}
          </el-button>
          <el-button
            v-else
            plain
            :loading="acting === item.purpose"
            @click="onWithdraw(item)"
          >
            撤回授权
          </el-button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.consent-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.consent-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.consent-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-2);
}
.consent-card__code {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  letter-spacing: 0.04em;
}
.consent-card h2 {
  margin-top: 2px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}
.consent-card__desc {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.7;
}
.consent-card__meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  padding: var(--space-3);
  background: var(--color-bg-muted);
  border-radius: var(--radius-md);
}
.consent-card__meta div {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}
.consent-card__meta dt {
  color: var(--color-text-tertiary);
}
.consent-card__meta dd {
  margin: 0;
  color: var(--color-text-secondary);
  font-family: var(--font-mono);
}
.consent-card__tip {
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-warning);
  background: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-md);
  padding: 8px 10px;
}
.consent-card__actions {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
}
@media (max-width: 960px) {
  .consent-grid {
    grid-template-columns: 1fr;
  }
}
</style>