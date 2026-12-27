<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { Delete, EditPen, Plus, Promotion, RefreshLeft, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  publishAnnouncement,
  restoreAnnouncement,
  revokeAnnouncement,
  updateAnnouncement,
  type AnnouncementItem,
} from '@/api/announcement'
import { ApiError } from '@/api/http'
import { fieldErrorMap, formatDateTime } from '@/utils/format'

/**
 * 管理端系统公告：ADMIN 新建草稿、编辑、发布群发、撤回。
 * 发布时由后端向当前所有启用账号写入 SYSTEM 通知；编辑已发布公告同步更新通知副本。
 */
const loading = ref(true)
const error = ref('')
const rows = ref<AnnouncementItem[]>([])
const dialogVisible = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const actionId = ref<number | null>(null)
const formError = ref('')
const formRef = ref<FormInstance>()
const form = reactive({
  title: '',
  content: '',
  link: '',
})

function validateLink(_rule: unknown, value: unknown, callback: (error?: string | Error) => void) {
  const trimmed = String(value ?? '').trim()
  if (trimmed && (!trimmed.startsWith('/') || trimmed.startsWith('//'))) {
    callback('仅支持以 / 开头的站内路径，且不能以 // 开头')
    return
  }
  callback()
}

const rules: FormRules = {
  title: [
    { required: true, message: '请填写公告标题', trigger: 'blur' },
    { max: 120, message: '公告标题不能超过 120 个字符', trigger: 'blur' },
  ],
  content: [
    { required: true, message: '请填写公告内容', trigger: 'blur' },
    { max: 500, message: '公告内容不能超过 500 个字符', trigger: 'blur' },
  ],
  link: [
    { max: 200, message: '公告链接不能超过 200 个字符', trigger: 'blur' },
    { validator: validateLink, trigger: 'blur' },
  ],
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  REVOKED: '已撤回',
}
const STATUS_TAG_TYPES: Record<string, 'info' | 'success' | 'warning'> = {
  DRAFT: 'info',
  PUBLISHED: 'success',
  REVOKED: 'warning',
}

const statusLabel = (status: string) => STATUS_LABELS[status] ?? status
const statusTagType = (status: string) => STATUS_TAG_TYPES[status] ?? 'info'

async function load() {
  loading.value = true
  error.value = ''
  try {
    rows.value = await listAnnouncements()
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '公告列表加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function resetForm() {
  form.title = ''
  form.content = ''
  form.link = ''
  formError.value = ''
}

function openCreate() {
  editingId.value = null
  resetForm()
  dialogVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function openEdit(row: AnnouncementItem) {
  if (row.status === 'REVOKED') return
  editingId.value = row.id
  form.title = row.title
  form.content = row.content
  form.link = row.link ?? ''
  formError.value = ''
  dialogVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function errorMessage(ex: unknown, fallback: string) {
  if (ex instanceof ApiError) {
    const fields = Object.values(fieldErrorMap(ex.fieldErrors))
    return fields.length > 0 ? fields.join('；') : ex.message
  }
  return ex instanceof Error ? ex.message : fallback
}

async function save() {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  saving.value = true
  formError.value = ''
  const payload = {
    title: form.title.trim(),
    content: form.content.trim(),
    link: form.link.trim() ? form.link.trim() : null,
  }
  try {
    if (editingId.value === null) {
      await createAnnouncement(payload)
      ElMessage.success('公告草稿已保存')
    } else {
      await updateAnnouncement(editingId.value, payload)
      ElMessage.success('公告已保存')
    }
    dialogVisible.value = false
    await load()
  } catch (ex) {
    formError.value = errorMessage(ex, '公告保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function publish(row: AnnouncementItem) {
  if (actionId.value !== null) return
  try {
    await ElMessageBox.confirm(
      `发布后将向当前所有启用账号发送系统通知。确认发布《${row.title}》？`,
      '发布系统公告',
      { confirmButtonText: '发布', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  actionId.value = row.id
  try {
    await publishAnnouncement(row.id)
    ElMessage.success('公告已发布并群发')
    await load()
  } catch (ex) {
    ElMessage.error(errorMessage(ex, '发布失败，请稍后重试'))
  } finally {
    actionId.value = null
  }
}

async function revoke(row: AnnouncementItem) {
  if (actionId.value !== null) return
  try {
    await ElMessageBox.confirm(
      `撤回后，用户通知中心将不再显示该公告；接收记录保留。确认撤回《${row.title}》？`,
      '撤回系统公告',
      { confirmButtonText: '撤回', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  actionId.value = row.id
  try {
    await revokeAnnouncement(row.id)
    ElMessage.success('公告已撤回')
    await load()
  } catch (ex) {
    ElMessage.error(errorMessage(ex, '撤回失败，请稍后重试'))
  } finally {
    actionId.value = null
  }
}

async function removeDraft(row: AnnouncementItem) {
  if (actionId.value !== null) return
  try {
    await ElMessageBox.confirm(
      `删除草稿后不可恢复。确认删除《${row.title}》？`,
      '删除系统公告草稿',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  actionId.value = row.id
  try {
    await deleteAnnouncement(row.id)
    ElMessage.success('公告草稿已删除')
    await load()
  } catch (ex) {
    ElMessage.error(errorMessage(ex, '删除失败，请稍后重试'))
  } finally {
    actionId.value = null
  }
}

async function restore(row: AnnouncementItem) {
  if (actionId.value !== null) return
  try {
    await ElMessageBox.confirm(
      `恢复后该公告将重新发布，撤回时隐藏的通知会恢复；用户自行删除的通知仍保持归档。确认恢复《${row.title}》？`,
      '恢复系统公告',
      { confirmButtonText: '恢复', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  actionId.value = row.id
  try {
    await restoreAnnouncement(row.id)
    ElMessage.success('公告已恢复发布')
    await load()
  } catch (ex) {
    ElMessage.error(errorMessage(ex, '恢复失败，请稍后重试'))
  } finally {
    actionId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="管理端 · 通知"
      title="系统公告"
      description="面向全校启用账号发布系统通知；草稿可编辑/删除，发布后可同步修改或撤回，已撤回公告可恢复发布。"
    >
      <template #actions>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建公告</el-button>
      </template>
    </PageHeader>

    <StatePanel
      v-if="loading"
      type="loading"
      title="正在加载系统公告"
      description="正在读取公告草稿、已发布公告与接收记录。"
    />
    <StatePanel
      v-else-if="error"
      type="error"
      title="系统公告加载失败"
      :description="error"
      @retry="load"
    />
    <StatePanel
      v-else-if="rows.length === 0"
      type="empty"
      title="暂无系统公告"
      description="新建一条公告草稿，完成编辑后再发布给启用账号。"
    />

    <section v-else class="hc-card hc-card--padded list-card">
      <el-table :data="rows" row-key="id" class="announcement-table">
        <el-table-column label="公告" min-width="260">
          <template #default="{ row }">
            <div class="announcement-title">{{ row.title }}</div>
            <div class="announcement-content">{{ row.content }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="96">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)" effect="plain">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="接收账号" width="96" align="right">
          <template #default="{ row }">{{ row.recipientCount }}</template>
        </el-table-column>
        <el-table-column label="更新时间" width="168">
          <template #default="{ row }">{{ formatDateTime(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="280" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button
                link
                type="primary"
                :icon="EditPen"
                :disabled="row.status === 'REVOKED' || actionId !== null"
                @click="openEdit(row)"
              >
                编辑
              </el-button>
              <el-button
                v-if="row.status === 'DRAFT'"
                link
                type="primary"
                :icon="Promotion"
                :loading="actionId === row.id"
                :disabled="actionId !== null"
                @click="publish(row)"
              >
                发布
              </el-button>
              <el-button
                v-if="row.status === 'DRAFT'"
                link
                type="danger"
                :icon="Delete"
                :loading="actionId === row.id"
                :disabled="actionId !== null"
                @click="removeDraft(row)"
              >
                删除
              </el-button>
              <el-button
                v-if="row.status === 'PUBLISHED'"
                link
                type="danger"
                :icon="RefreshLeft"
                :loading="actionId === row.id"
                :disabled="actionId !== null"
                @click="revoke(row)"
              >
                撤回
              </el-button>
              <el-button
                v-if="row.status === 'REVOKED'"
                link
                type="primary"
                :icon="RefreshRight"
                :loading="actionId === row.id"
                :disabled="actionId !== null"
                @click="restore(row)"
              >
                恢复
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId === null ? '新建系统公告' : '编辑系统公告'"
      width="min(620px, 94vw)"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="标题" prop="title">
          <el-input v-model="form.title" maxlength="120" show-word-limit placeholder="请输入公告标题" />
        </el-form-item>
        <el-form-item label="内容" prop="content">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="5"
            maxlength="500"
            show-word-limit
            placeholder="请输入公告正文，支持换行"
          />
        </el-form-item>
        <el-form-item label="站内链接（可选）" prop="link">
          <el-input v-model="form.link" maxlength="200" placeholder="例如 /student；仅支持 / 开头的站内路径" />
        </el-form-item>
      </el-form>
      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
      <p class="form-hint">发布后将向当前所有启用账号发送一条「系统通知」。</p>
      <template #footer>
        <el-button :disabled="saving" @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.list-card {
  min-width: 0;
}

.announcement-table {
  width: 100%;
}

.announcement-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.announcement-content {
  margin-top: 3px;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

.row-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
}

.form-error {
  margin: 0 0 var(--space-2);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.form-hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.6;
}
</style>
