<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { Plus, RefreshRight, Search } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import { createUser, importUsers, listUsers, previewUserImport, resetUserPassword, setUserEnabled, updateUserProfile } from '@/api/admin'
import type { UserImportPreviewResponse } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { Role, UserPasswordResetResponse, UserView } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { ROLE_LABELS, fieldErrorMap, formatDateTime } from '@/utils/format'
import { readPositiveIntQuery, readStringQuery, useRouteQuery } from '@/utils/queryState'

type SexCode = 'MALE' | 'FEMALE'
type GradeCode = 'UG1' | 'UG2' | 'UG3' | 'UG4'

const SEX_LABELS: Record<SexCode, string> = { MALE: '男', FEMALE: '女' }
const GRADE_LABELS: Record<GradeCode, string> = {
  UG1: '大一',
  UG2: '大二',
  UG3: '大三',
  UG4: '大四',
}

function sexLabel(sex: string | null): string {
  if (!sex) return '未设置'
  return SEX_LABELS[sex as SexCode] || sex
}

function gradeLabel(grade: string | null): string {
  if (!grade) return '未设置'
  return GRADE_LABELS[grade as GradeCode] || grade
}

function profileGroupLabel(user: UserView): string {
  if (user.role !== 'STUDENT' || !user.sex || !user.grade) return '—'
  return `${user.grade}_${user.sex.charAt(0)}` // 供核对与规则分组编码（UG1_M / UG1_F …）
}

const auth = useAuthStore()
const route = useRoute()
const routeQuery = useRouteQuery(route)
const PAGE_SIZES = [10, 20, 50, 100]
const ROLE_FILTER_VALUES = ['ALL', ...Object.keys(ROLE_LABELS)]
const PAGE_SIZE_VALUES = PAGE_SIZES.map((item) => String(item))
const loading = ref(true)
const loadError = ref('')
const users = ref<UserView[]>([])
const roleFilter = ref(readStringQuery(route.query, 'role', ROLE_FILTER_VALUES, 'ALL'))
const keyword = ref(typeof route.query.keyword === 'string' ? route.query.keyword.slice(0, 50) : '')
const page = ref(readPositiveIntQuery(route.query, 'page', 1))
const size = ref(Number(readStringQuery(route.query, 'size', PAGE_SIZE_VALUES, '20')))
const total = ref(0)
const totalPages = ref(0)

function syncUsersQuery() {
  void routeQuery.replace(
    { role: roleFilter.value, keyword: keyword.value.trim(), page: page.value, size: String(size.value) },
    { role: 'ALL', keyword: '', page: 1, size: '20' },
  )
}

let loadSeq = 0
let keywordTimer: ReturnType<typeof setTimeout> | undefined

async function loadUsers(showLoading = true) {
  const seq = ++loadSeq
  if (showLoading) {
    loading.value = true
    loadError.value = ''
  }
  try {
    const result = await listUsers({
      role: roleFilter.value === 'ALL' ? undefined : roleFilter.value,
      keyword: keyword.value.trim() || undefined,
      page: page.value,
      size: size.value,
    })
    if (seq !== loadSeq) return
    if (result.items.length === 0 && result.total > 0 && page.value > result.totalPages) {
      page.value = Math.max(1, result.totalPages)
      await loadUsers(showLoading)
      return
    }
    users.value = result.items
    total.value = result.total
    totalPages.value = result.totalPages
    loadError.value = ''
    syncUsersQuery()
  } catch (error) {
    if (seq !== loadSeq) return
    const message = error instanceof ApiError ? error.message : '账号列表加载失败'
    if (showLoading) loadError.value = message
    else ElMessage.error(message)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(roleFilter, () => {
  page.value = 1
  void loadUsers()
})

watch(keyword, () => {
  if (keywordTimer) clearTimeout(keywordTimer)
  keywordTimer = setTimeout(() => {
    page.value = 1
    void loadUsers()
  }, 350)
})

watch(routeQuery.query, (query) => {
  const nextRole = readStringQuery(query, 'role', ROLE_FILTER_VALUES, 'ALL')
  const nextKeyword = typeof query.keyword === 'string' ? query.keyword.slice(0, 50) : ''
  const nextPage = readPositiveIntQuery(query, 'page', 1)
  const nextSize = Number(readStringQuery(query, 'size', PAGE_SIZE_VALUES, '20'))
  const sizeChanged = nextSize !== size.value
  if (nextRole !== roleFilter.value) roleFilter.value = nextRole
  if (nextKeyword !== keyword.value) keyword.value = nextKeyword
  if (sizeChanged) {
    size.value = nextSize
    page.value = 1
    void loadUsers()
  } else if (nextPage !== page.value) {
    page.value = nextPage
    void loadUsers()
  }
})

function handlePageChange(nextPage: number) {
  page.value = nextPage
  void loadUsers()
}

function handleSizeChange(nextSize: number) {
  size.value = nextSize
  page.value = 1
  void loadUsers()
}

// ---------- 新建账号 ----------
const dialogVisible = ref(false)
const submitting = ref(false)
const submitError = ref('')
const formRef = ref<FormInstance>()
const form = reactive({
  login: '',
  displayName: '',
  role: 'STUDENT' as Role,
  password: 'Demo@1234',
  sex: '' as '' | SexCode,
  grade: '' as '' | GradeCode,
})
const rules: FormRules = {
  login: [
    { required: true, message: '请输入账号', trigger: 'blur' },
    {
      pattern: /^[A-Za-z0-9_.-]{3,30}$/,
      message: '账号须为 3 至 30 位字母、数字、点、下划线或连字符',
      trigger: 'blur',
    },
  ],
  displayName: [
    { required: true, message: '请输入姓名', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
  password: [
    { required: true, message: '请输入初始密码', trigger: 'blur' },
    { min: 8, max: 72, message: '密码长度为 8 至 72 位', trigger: 'blur' },
  ],
}

function openCreate() {
  form.login = ''
  form.displayName = ''
  form.role = 'STUDENT'
  form.password = 'Demo@1234'
  form.sex = ''
  form.grade = ''
  submitError.value = ''
  formRef.value?.clearValidate()
  dialogVisible.value = true
}

async function submitCreate() {
  if (submitting.value) return
  submitError.value = ''
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    const isStudent = form.role === 'STUDENT'
    const created = await createUser({
      login: form.login.trim(),
      displayName: form.displayName.trim(),
      role: form.role,
      password: form.password,
      sex: isStudent && form.sex ? form.sex : null,
      grade: isStudent && form.grade ? form.grade : null,
    })
    ElMessage.success(`账号 ${created.login} 已创建`)
    dialogVisible.value = false
    await loadUsers(false)
  } catch (error) {
    if (error instanceof ApiError) {
      const fields = fieldErrorMap(error.fieldErrors)
      submitError.value = fields.login || error.message
    } else {
      submitError.value = '创建账号失败，请稍后重试'
    }
  } finally {
    submitting.value = false
  }
}

// ---------- CSV 批量导入（EXAM-07）：预检 → 确认导入，两阶段均由后端校验 ----------
const IMPORT_TEMPLATE =
  '登录名,姓名,角色,密码,性别,年级\nimp_stu1,导入学生一,STUDENT,Demo@1234,MALE,UG1\nimp_tea1,导入教师一,TEACHER,Demo@1234,,'
const importVisible = ref(false)
const importContent = ref('')
const importPreview = ref<UserImportPreviewResponse | null>(null)
const importPreviewing = ref(false)
const importSubmitting = ref(false)
const importError = ref('')

function openImport() {
  importContent.value = ''
  importPreview.value = null
  importError.value = ''
  importVisible.value = true
}

async function runImportPreview() {
  if (importPreviewing.value || !importContent.value.trim()) {
    if (!importContent.value.trim()) importError.value = '请粘贴或填入 CSV 内容后再预检'
    return
  }
  importPreviewing.value = true
  importError.value = ''
  try {
    importPreview.value = await previewUserImport(importContent.value)
  } catch (error) {
    importError.value = error instanceof ApiError ? error.message : '预检失败，请稍后重试'
    importPreview.value = null
  } finally {
    importPreviewing.value = false
  }
}

async function confirmImport() {
  if (importSubmitting.value || !importPreview.value || importPreview.value.validCount === 0) return
  importSubmitting.value = true
  importError.value = ''
  try {
    const result = await importUsers(importContent.value)
    ElMessage.success(`批量导入完成：创建 ${result.created} 个账号，跳过 ${result.skipped} 行无效内容`)
    importVisible.value = false
    page.value = 1
    await loadUsers(false)
  } catch (error) {
    importError.value = error instanceof ApiError ? error.message : '导入失败，请稍后重试'
  } finally {
    importSubmitting.value = false
  }
}

// ---------- 设置学生性别 / 年级 ----------
const profileVisible = ref(false)
const profileSubmitting = ref(false)
const profileError = ref('')
const profileTarget = ref<UserView | null>(null)
const profileForm = reactive({ sex: '' as '' | SexCode, grade: '' as '' | GradeCode })

function openProfile(user: UserView) {
  profileTarget.value = user
  profileForm.sex = (user.sex as SexCode | null) || ''
  profileForm.grade = (user.grade as GradeCode | null) || ''
  profileError.value = ''
  profileVisible.value = true
}

async function submitProfile() {
  const target = profileTarget.value
  if (!target || profileSubmitting.value) return
  profileSubmitting.value = true
  profileError.value = ''
  try {
    await updateUserProfile(target.id, {
      sex: profileForm.sex || null,
      grade: profileForm.grade || null,
    })
    ElMessage.success(`已更新 ${target.login} 的性别与年级`)
    profileVisible.value = false
    await loadUsers(false)
  } catch (error) {
    profileError.value = error instanceof ApiError ? error.message : '保存失败，请稍后重试'
  } finally {
    profileSubmitting.value = false
  }
}

// ---------- 管理员重置他人密码（SEC-01c） ----------
const resetVisible = ref(false)
const resetResult = ref<UserPasswordResetResponse | null>(null)

async function handleResetPassword(user: UserView) {
  // 当前登录账号请走个人中心改密；停用账号不可重置（按钮已隐藏，此处为兜底）
  if (user.id === auth.user?.id || !user.enabled) return
  try {
    await ElMessageBox.confirm(
      `确认重置 ${user.displayName}（${user.login}）的登录密码？重置后原密码和该账号所有已登录会话立即失效；系统将生成仅显示一次的一次性临时密码，对方首次登录后必须修改密码。`,
      '重置密码',
      { confirmButtonText: '重置密码', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    resetResult.value = await resetUserPassword(user.id)
    resetVisible.value = true
    ElMessage.success(`已重置账号 ${user.login} 的密码`)
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '重置密码失败，请稍后重试')
  }
}

async function copyResetPassword() {
  const password = resetResult.value?.temporaryPassword
  if (!password) return
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
    await navigator.clipboard.writeText(password)
    ElMessage.success('临时密码已复制')
  } catch {
    ElMessage.warning('浏览器未允许自动复制，请手动选择临时密码复制')
  }
}

/** 关闭弹窗（含 Esc/关闭按钮/点击遮罩）后立即清空一次性临时密码状态，避免残留。 */
watch(resetVisible, (visible) => {
  if (!visible) resetResult.value = null
})

async function toggleEnabled(user: UserView) {
  const next = !user.enabled
  if (!next) {
    try {
      await ElMessageBox.confirm(
        `停用后账号 ${user.login} 将无法登录，已建立的会话会在下一次请求或重新登录时失效。是否停用？`,
        '停用账号',
        { confirmButtonText: '确认停用', cancelButtonText: '取消', type: 'warning' },
      )
    } catch {
      return
    }
  }
  try {
    await setUserEnabled(user.id, next)
    ElMessage.success(next ? `已启用账号 ${user.login}` : `已停用账号 ${user.login}`)
    await loadUsers(false)
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '操作失败，请稍后重试')
  }
}

onMounted(() => loadUsers())

onBeforeUnmount(() => {
  if (keywordTimer) clearTimeout(keywordTimer)
  // 切换页面/组件卸载时清空一次性临时密码，不写入任何浏览器存储
  resetResult.value = null
  resetVisible.value = false
})
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 账号管理"
      title="账号与角色"
      description="创建学生、教师与管理员账号，按需停用、重新启用或重置密码。管理员重置密码会生成一次性临时密码，目标账号首次登录须先改密；当前登录账号不能在此重置自己，请前往个人中心修改密码。"
    >
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadUsers()">刷新</el-button>
        <el-button plain @click="openImport">批量导入</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建账号</el-button>
      </template>
    </PageHeader>

    <section class="hc-card hc-card--padded">
      <div class="toolbar">
        <div class="toolbar__left">
          <el-input v-model="keyword" placeholder="搜索姓名或账号" clearable :prefix-icon="Search" style="width: 240px" />
          <el-select v-model="roleFilter" style="width: 150px">
            <el-option label="全部角色" value="ALL" />
            <el-option label="学生" value="STUDENT" />
            <el-option label="教师" value="TEACHER" />
            <el-option label="管理员" value="ADMIN" />
            <el-option label="普通用户" value="GENERAL_USER" />
            <el-option label="院系教务" value="ACADEMIC_AFFAIRS" />
          </el-select>
          <span class="toolbar__count">共 {{ total }} 个账号</span>
        </div>
        <div class="role-legend">
          <span><i class="dot dot--student"></i>学生：仅本人已发布数据</span>
          <span><i class="dot dot--teacher"></i>教师：仅授权班级</span>
          <span><i class="dot dot--admin"></i>管理员：全局治理</span>
        </div>
      </div>

      <StatePanel v-if="loading" type="loading" title="正在加载账号列表" />
      <StatePanel v-else-if="loadError" type="error" title="账号列表加载失败" :description="loadError" @retry="loadUsers()" />
      <StatePanel
        v-else-if="users.length === 0"
        type="empty"
        title="没有找到匹配结果"
        description="调整筛选条件或换一页重试。"
      />
      <div v-else class="table-shell">
        <el-table :data="users" style="width: 100%">
          <el-table-column label="账号" min-width="150">
            <template #default="{ row }">
              <span class="account-cell">
                <strong class="mono account-login" :title="row.login">{{ row.login }}</strong>
                <span v-if="row.id === auth.user?.id" class="self-tag">当前账号</span>
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="displayName" label="姓名" min-width="140" show-overflow-tooltip />
          <el-table-column label="角色" min-width="110">
            <template #default="{ row }">
              <span class="role-chip" :class="`role-chip--${row.role.toLowerCase()}`">{{ ROLE_LABELS[row.role] || row.role }}</span>
            </template>
          </el-table-column>
          <el-table-column label="性别 / 年级" min-width="130">
            <template #default="{ row }">
              <span v-if="row.role === 'STUDENT'">{{ sexLabel(row.sex) }} · {{ gradeLabel(row.grade) }}</span>
              <span v-else class="muted">—</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <StatusTag :status="row.enabled ? 'ENABLED' : 'CLOSED'" :label="row.enabled ? '已启用' : '已停用'" />
            </template>
          </el-table-column>
          <el-table-column label="创建时间" min-width="160">
            <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="260" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.role === 'STUDENT'" link type="primary" @click="openProfile(row)">
                性别年级
              </el-button>
              <el-button
                v-if="row.id !== auth.user?.id && row.enabled"
                link
                type="warning"
                @click="handleResetPassword(row)"
              >
                重置密码
              </el-button>
              <el-button
                v-if="row.id !== auth.user?.id"
                link
                :type="row.enabled ? 'danger' : 'primary'"
                @click="toggleEnabled(row)"
              >
                {{ row.enabled ? '停用账号' : '重新启用' }}
              </el-button>
              <span v-else-if="row.role !== 'STUDENT'" class="muted">不可重置/停用自己</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div v-if="!loading && !loadError && total > 0" class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="size"
          :page-sizes="PAGE_SIZES"
          :total="total"
          background
          layout="total, sizes, prev, pager, next, jumper"
          @current-change="handlePageChange"
          @size-change="handleSizeChange"
        />
      </div>
    </section>

    <el-dialog v-model="dialogVisible" title="新建账号" width="min(520px, 94vw)" destroy-on-close>
      <div class="dialog-hint">
        新账号创建后可在“班级与授权”中分配班级归属（学生）或授予班级访问权限（教师）。演示环境默认初始密码为
        <code>Demo@1234</code>，正式使用请更换为强密码。
      </div>
      <div v-if="submitError" class="dialog-error" role="alert">{{ submitError }}</div>
      <el-form ref="formRef" :model="form" :rules="rules" label-position="right" label-width="96px">
        <el-form-item label="账号" prop="login">
          <el-input v-model="form.login" maxlength="30" placeholder="例如 student_d" autocomplete="off" />
        </el-form-item>
        <el-form-item label="姓名" prop="displayName">
          <el-input v-model="form.displayName" maxlength="50" placeholder="例如 学生丁（请使用虚构姓名）" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="form.role" style="width: 100%">
            <el-option label="学生（仅查看本人已发布数据）" value="STUDENT" />
            <el-option label="教师（仅访问已授权班级）" value="TEACHER" />
            <el-option label="管理员（维护账号、班级、规则）" value="ADMIN" />
            <el-option label="普通用户（个人中心与通知）" value="GENERAL_USER" />
            <el-option label="院系教务（个人中心与通知）" value="ACADEMIC_AFFAIRS" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.role === 'STUDENT'" label="性别">
          <el-select v-model="form.sex" clearable placeholder="选填（国标评分按性别分表）" style="width: 100%">
            <el-option label="男" value="MALE" />
            <el-option label="女" value="FEMALE" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.role === 'STUDENT'" label="年级">
          <el-select v-model="form.grade" clearable placeholder="选填（国标评分按年级分表）" style="width: 100%">
            <el-option label="大一（UG1）" value="UG1" />
            <el-option label="大二（UG2）" value="UG2" />
            <el-option label="大三（UG3）" value="UG3" />
            <el-option label="大四（UG4）" value="UG4" />
          </el-select>
        </el-form-item>
        <el-form-item label="初始密码" prop="password">
          <el-input v-model="form.password" type="password" show-password maxlength="72" autocomplete="new-password" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">创建账号</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="profileVisible" title="设置学生性别与年级" width="min(460px, 94vw)" destroy-on-close>
      <div class="dialog-hint">
        国标《国家学生体质健康标准（2014年修订）》大学组按“年级 + 性别”套用不同评分表（如 UG1_M 为大一男生）。
        未设置时，该生在正式批次中将按班级默认分组处理，可能无法命中对应评分表。
      </div>
      <div v-if="profileError" class="dialog-error" role="alert">{{ profileError }}</div>
      <el-form label-position="right" label-width="84px">
        <el-form-item label="学生">
          <strong class="mono">{{ profileTarget?.login }}</strong>
          <span style="margin-left: 8px">{{ profileTarget?.displayName }}</span>
        </el-form-item>
        <el-form-item label="性别">
          <el-select v-model="profileForm.sex" clearable placeholder="未设置" style="width: 100%">
            <el-option label="男" value="MALE" />
            <el-option label="女" value="FEMALE" />
          </el-select>
        </el-form-item>
        <el-form-item label="年级">
          <el-select v-model="profileForm.grade" clearable placeholder="未设置" style="width: 100%">
            <el-option label="大一（UG1）" value="UG1" />
            <el-option label="大二（UG2）" value="UG2" />
            <el-option label="大三（UG3）" value="UG3" />
            <el-option label="大四（UG4）" value="UG4" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="profileForm.sex && profileForm.grade" label="对应分组">
          <span class="mono">{{ profileForm.grade }}_{{ profileForm.sex.charAt(0) }}</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="profileVisible = false">取消</el-button>
        <el-button type="primary" :loading="profileSubmitting" @click="submitProfile">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="resetVisible"
      title="临时密码（仅显示一次）"
      width="min(520px, 94vw)"
      :close-on-click-modal="false"
      @closed="resetResult = null"
    >
      <div v-if="resetResult" class="reset-result">
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          title="请通过安全渠道告知本人"
          description="关闭本窗口后无法再次查看；对方首次登录后须立即修改密码。不要发送到群聊或公共文档。"
        />
        <dl class="reset-result__meta">
          <dt>账号</dt>
          <dd class="mono">{{ resetResult.login }}</dd>
          <dt>姓名</dt>
          <dd>{{ resetResult.displayName }}</dd>
          <dt>临时密码</dt>
          <dd>
            <el-input
              :model-value="resetResult.temporaryPassword"
              readonly
              aria-label="临时密码"
              class="reset-result__password"
            >
              <template #append>
                <el-button @click="copyResetPassword">复制临时密码</el-button>
              </template>
            </el-input>
          </dd>
        </dl>
        <p class="reset-result__hint">
          目标账号的旧会话已失效；本人首次使用临时密码登录后，必须先修改密码才能继续使用系统。
        </p>
      </div>
      <template #footer>
        <el-button type="primary" @click="resetVisible = false">我已告知，关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="importVisible" title="批量导入账号（CSV）" width="min(720px, 94vw)" destroy-on-close>
      <div class="dialog-hint">
        支持 CSV 两阶段导入：先「预检」得到逐行校验结果（不写库），确认后「导入」创建有效行。
        列序：<code>登录名,姓名,角色,密码,性别,年级</code>；首行表头可保留（自动识别），性别/年级仅学生填写、
        可留空；单次最多 500 行。校验规则与「新建账号」一致，无效行会被跳过并在明细中给出原因。
      </div>
      <div v-if="importError" class="dialog-error" role="alert">{{ importError }}</div>
      <el-input
        v-model="importContent"
        type="textarea"
        :rows="6"
        :placeholder="IMPORT_TEMPLATE"
        class="import-textarea"
        spellcheck="false"
      />
      <div class="import-actions">
        <el-button :loading="importPreviewing" :disabled="!importContent.trim()" @click="runImportPreview">
          预检（不写库）
        </el-button>
        <el-button link @click="importContent = IMPORT_TEMPLATE">填入示例</el-button>
      </div>
      <template v-if="importPreview">
        <div class="import-summary">
          <span>共 {{ importPreview.total }} 行</span>
          <el-tag size="small" type="success" effect="light">有效 {{ importPreview.validCount }}</el-tag>
          <el-tag size="small" type="danger" effect="light">无效 {{ importPreview.invalidCount }}</el-tag>
        </div>
        <el-table :data="importPreview.rows" size="small" max-height="260" stripe>
          <el-table-column prop="line" label="行" width="56" />
          <el-table-column prop="login" label="登录名" min-width="120" show-overflow-tooltip />
          <el-table-column prop="displayName" label="姓名" min-width="100" show-overflow-tooltip />
          <el-table-column prop="role" label="角色" width="84" />
          <el-table-column label="校验结果" min-width="220" show-overflow-tooltip>
            <template #default="{ row }">
              <el-tag v-if="row.valid" size="small" type="success" effect="light">通过</el-tag>
              <span v-else class="import-errors">{{ row.errors.join('；') }}</span>
            </template>
          </el-table-column>
        </el-table>
      </template>
      <template #footer>
        <el-button @click="importVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="importSubmitting"
          :disabled="!importPreview || importPreview.validCount === 0"
          @click="confirmImport"
        >
          导入有效行
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.toolbar__left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.toolbar__count {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

/* 批量导入对话框 */
.import-textarea :deep(textarea) {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

.import-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.import-summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-3) 0 var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.import-errors {
  white-space: nowrap;
  font-size: var(--text-xs);
  color: var(--color-danger);
  line-height: 1.6;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
  max-width: 100%;
  overflow-x: auto;
}

.pagination-bar :deep(.el-pagination) {
  flex-wrap: wrap;
  row-gap: 8px;
}

.role-legend {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.role-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
}

.dot--student {
  background: var(--color-info);
}

.dot--teacher {
  background: var(--color-primary);
}

.dot--admin {
  background: var(--color-primary);
}

.account-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.account-login {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.self-tag {
  flex: 0 0 auto;
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1.6;
  padding: 1px 6px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  white-space: nowrap;
}

.role-chip {
  display: inline-flex;
  padding: 2px 9px;
  border-radius: var(--radius-xl);
  font-size: var(--text-xs);
  font-weight: 600;
}

.role-chip--student {
  background: var(--color-info-soft);
  color: var(--color-info);
}

.role-chip--teacher {
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
}

.role-chip--admin {
  background: var(--color-text-primary);
  color: var(--color-bg-surface);
}

.role-chip--general_user {
  background: var(--color-info-soft);
  color: var(--color-info);
}

.role-chip--academic_affairs {
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
}

.reset-result {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.reset-result__meta {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 8px 12px;
  margin: 0;
  align-items: center;
}

.reset-result__meta dt {
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}

.reset-result__meta dd {
  min-width: 0;
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}

.reset-result__password {
  width: 100%;
}

.reset-result__hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.65;
}

.dialog-hint {
  margin-bottom: 14px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.dialog-hint code {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  color: var(--color-text-secondary);
  background: var(--color-bg-surface);
  padding: 1px 5px;
  border-radius: var(--radius-sm);
}

.dialog-error {
  margin-bottom: 13px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
}
</style>
