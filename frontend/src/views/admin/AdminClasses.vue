<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { Plus, RefreshRight } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHelpTip from '@/components/PageHelpTip.vue'
import StatePanel from '@/components/StatePanel.vue'
import StatusTag from '@/components/StatusTag.vue'
import {
  addClassStudent,
  addClassTeacher,
  createClass,
  getClassCandidates,
  getClassMembers,
  importClassMembers,
  listAccessibleClasses,
  previewClassMemberImport,
  removeClassStudent,
  removeClassTeacher,
  updateClass,
} from '@/api/admin'
import type { ClassMemberImportPreviewResponse } from '@/api/admin'
import { ApiError } from '@/api/http'
import type { ClassCandidatesResponse, ClassMembersResponse, ClassView, MemberView } from '@/api/types'
import { fieldErrorMap, formatDateTime } from '@/utils/format'
import { readPositiveIntQuery, useRouteQuery } from '@/utils/queryState'

const route = useRoute()
const routeQuery = useRouteQuery(route)
const loading = ref(true)
const loadError = ref('')
const classes = ref<ClassView[]>([])
const selectedId = ref<number | null>(null)
let pendingClassId: number | null = (() => {
  const value = readPositiveIntQuery(route.query, 'classId', 0)
  return value > 0 ? value : null
})()

function syncClassQuery() {
  if (selectedId.value) void routeQuery.replace({ classId: selectedId.value }, { classId: null })
}

const membersLoading = ref(false)
const membersError = ref('')
const membersData = ref<ClassMembersResponse | null>(null)
const candidates = ref<ClassCandidatesResponse>({ students: [], teachers: [] })
let membersEpoch = 0

const selectedClass = computed(() => classes.value.find((c) => c.id === selectedId.value) || null)
const studentMembers = computed(() => membersData.value?.members.filter((m) => m.roleInClass === 'STUDENT') || [])
const teacherMembers = computed(() => membersData.value?.members.filter((m) => m.roleInClass === 'TEACHER') || [])

async function loadClasses(selectId?: number, showLoading = true) {
  if (showLoading) {
    loading.value = true
    loadError.value = ''
  }
  try {
    classes.value = await listAccessibleClasses()
    const target = selectId ?? pendingClassId ?? selectedId.value
    pendingClassId = null
    if (target && classes.value.some((c) => c.id === target)) {
      selectedId.value = target
    } else {
      selectedId.value = classes.value[0]?.id ?? null
    }
    syncClassQuery()
    if (selectedId.value) {
      await loadMembers(selectedId.value)
    } else {
      membersData.value = null
    }
  } catch (error) {
    const message = error instanceof ApiError ? error.message : '班级列表加载失败'
    if (showLoading) loadError.value = message
    else ElMessage.error(message)
  } finally {
    if (showLoading) loading.value = false
  }
}

async function reloadClassSummaries() {
  try {
    classes.value = await listAccessibleClasses()
  } catch {
    // 汇总数字刷新失败不阻塞当前成员操作
  }
}

async function loadCandidates(classId: number) {
  try {
    candidates.value = await getClassCandidates(classId)
  } catch {
    candidates.value = { students: [], teachers: [] }
  }
}

async function loadMembers(classId: number) {
  const epoch = ++membersEpoch
  membersLoading.value = true
  membersError.value = ''
  try {
    const data = await getClassMembers(classId)
    if (epoch !== membersEpoch) return
    membersData.value = data
    await loadCandidates(classId)
  } catch (error) {
    if (epoch !== membersEpoch) return
    membersData.value = null
    membersError.value = error instanceof ApiError ? error.message : '班级成员加载失败'
  } finally {
    if (epoch === membersEpoch) membersLoading.value = false
  }
}

function selectClass(id: number) {
  if (selectedId.value === id) return
  selectedId.value = id
  syncClassQuery()
  loadMembers(id)
}

watch(routeQuery.query, (query) => {
  const nextId = readPositiveIntQuery(query, 'classId', 0)
  if (nextId > 0 && nextId !== selectedId.value && classes.value.some((c) => c.id === nextId)) {
    selectedId.value = nextId
    void loadMembers(nextId)
  }
})

// ---------- 新建 / 编辑班级 ----------
const classDialog = ref(false)
const classMode = ref<'create' | 'edit'>('create')
const classSaving = ref(false)
const classError = ref('')
const classFormRef = ref<FormInstance>()
const classForm = reactive({ name: '', academicYear: '', major: '', groupCode: '' })
const classRules: FormRules = {
  name: [
    { required: true, message: '请输入班级名称', trigger: 'blur' },
    { max: 100, message: '不能超过 100 个字符', trigger: 'blur' },
  ],
  academicYear: [
    { required: true, message: '请输入学年', trigger: 'blur' },
    { max: 20, message: '不能超过 20 个字符', trigger: 'blur' },
  ],
  groupCode: [
    { required: true, message: '请输入分组编码', trigger: 'blur' },
    { pattern: /^[A-Za-z0-9_]{2,30}$/, message: '须为 2 至 30 位字母、数字或下划线', trigger: 'blur' },
  ],
}

function openCreateClass() {
  classMode.value = 'create'
  classForm.name = ''
  classForm.academicYear = '2026-2027'
  classForm.major = ''
  classForm.groupCode = 'DEMO'
  classError.value = ''
  classFormRef.value?.clearValidate()
  classDialog.value = true
}

function openEditClass() {
  if (!selectedClass.value) return
  classMode.value = 'edit'
  classForm.name = selectedClass.value.name
  classForm.academicYear = selectedClass.value.academicYear
  classForm.major = selectedClass.value.major || ''
  classForm.groupCode = selectedClass.value.groupCode
  classError.value = ''
  classFormRef.value?.clearValidate()
  classDialog.value = true
}

async function submitClass() {
  if (classSaving.value) return
  classError.value = ''
  const valid = await classFormRef.value?.validate().catch(() => false)
  if (!valid) return
  classSaving.value = true
  const payload = {
    name: classForm.name.trim(),
    academicYear: classForm.academicYear.trim(),
    major: classForm.major.trim(),
    groupCode: classForm.groupCode.trim().toUpperCase(),
  }
  try {
    if (classMode.value === 'create') {
      const created = await createClass(payload)
      ElMessage.success(`班级「${created.name}」已创建`)
      classDialog.value = false
      await loadClasses(created.id, false)
    } else if (selectedId.value) {
      await updateClass(selectedId.value, payload)
      ElMessage.success('班级信息已更新')
      classDialog.value = false
      await loadClasses(selectedId.value, false)
    }
  } catch (error) {
    if (error instanceof ApiError) {
      const fields = fieldErrorMap(error.fieldErrors)
      classError.value = fields.name || fields.groupCode || error.message
    } else {
      classError.value = '保存班级失败，请稍后重试'
    }
  } finally {
    classSaving.value = false
  }
}

// ---------- 添加 / 移除成员 ----------
const memberDialog = ref(false)
const memberKind = ref<'STUDENT' | 'TEACHER'>('STUDENT')
const memberUserId = ref<number | null>(null)
const memberSaving = ref(false)
const memberError = ref('')

// ---------- 班级名单批量导入（两阶段） ----------
const IMPORT_TEMPLATE = '登录名\n20240001\n20240002'
const memberImportVisible = ref(false)
const memberImportContent = ref('')
const memberImportPreview = ref<ClassMemberImportPreviewResponse | null>(null)
const memberImportPreviewing = ref(false)
const memberImportSubmitting = ref(false)
const memberImportError = ref('')

function openMemberImport() {
  if (!selectedId.value) return
  memberImportContent.value = ''
  memberImportPreview.value = null
  memberImportError.value = ''
  memberImportVisible.value = true
}

async function runMemberImportPreview() {
  if (!selectedId.value || memberImportPreviewing.value || !memberImportContent.value.trim()) {
    if (!memberImportContent.value.trim()) memberImportError.value = '请粘贴或填入 CSV 内容后再预检'
    return
  }
  memberImportPreviewing.value = true
  memberImportError.value = ''
  try {
    memberImportPreview.value = await previewClassMemberImport(selectedId.value, memberImportContent.value)
  } catch (error) {
    memberImportError.value = error instanceof ApiError ? error.message : '预检失败，请稍后重试'
    memberImportPreview.value = null
  } finally {
    memberImportPreviewing.value = false
  }
}

async function confirmMemberImport() {
  if (!selectedId.value || memberImportSubmitting.value || !memberImportPreview.value
    || memberImportPreview.value.validCount === 0) return
  memberImportSubmitting.value = true
  memberImportError.value = ''
  try {
    const result = await importClassMembers(selectedId.value, memberImportContent.value)
    ElMessage.success(`批量导入完成：加入 ${result.added} 名学生，跳过 ${result.skipped} 行无效内容`)
    memberImportVisible.value = false
    await loadClasses(selectedId.value, false)
  } catch (error) {
    memberImportError.value = error instanceof ApiError ? error.message : '导入失败，请稍后重试'
  } finally {
    memberImportSubmitting.value = false
  }
}

const memberCandidates = computed(() =>
  memberKind.value === 'STUDENT' ? candidates.value.students : candidates.value.teachers,
)

function openAddMember(kind: 'STUDENT' | 'TEACHER') {
  memberKind.value = kind
  memberUserId.value = null
  memberError.value = ''
  memberDialog.value = true
}

async function submitAddMember() {
  if (!selectedId.value || memberSaving.value) return
  if (!memberUserId.value) {
    memberError.value = memberKind.value === 'STUDENT' ? '请选择要加入班级的学生' : '请选择要授权的教师'
    return
  }
  memberSaving.value = true
  memberError.value = ''
  try {
    const data =
      memberKind.value === 'STUDENT'
        ? await addClassStudent(selectedId.value, memberUserId.value)
        : await addClassTeacher(selectedId.value, memberUserId.value)
    membersData.value = data
    memberDialog.value = false
    ElMessage.success(memberKind.value === 'STUDENT' ? '学生已加入班级' : '教师授权已生效')
    await Promise.all([reloadClassSummaries(), loadCandidates(selectedId.value)])
  } catch (error) {
    memberError.value = error instanceof ApiError ? error.message : '操作失败，请稍后重试'
  } finally {
    memberSaving.value = false
  }
}

async function handleRemoveStudent(member: MemberView) {
  if (!selectedId.value) return
  try {
    await ElMessageBox.confirm(
      `移除后 ${member.displayName}（${member.login}）将不再属于本班级，且无法查看/参与本班后续批次；历史成绩保留。是否继续？`,
      '移除学生',
      { confirmButtonText: '确认移除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    membersData.value = await removeClassStudent(selectedId.value, member.userId)
    ElMessage.success('学生已从班级移除')
    await Promise.all([reloadClassSummaries(), loadCandidates(selectedId.value)])
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '移除失败')
  }
}

async function handleRemoveTeacher(member: MemberView) {
  if (!selectedId.value) return
  try {
    await ElMessageBox.confirm(
      `撤销后 ${member.displayName}（${member.login}）将立即失去本班级所有接口的访问权限（返回 403）。是否继续？`,
      '撤销教师授权',
      { confirmButtonText: '确认撤销', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    membersData.value = await removeClassTeacher(selectedId.value, member.userId)
    ElMessage.success('教师授权已撤销')
    await Promise.all([reloadClassSummaries(), loadCandidates(selectedId.value)])
  } catch (error) {
    ElMessage.error(error instanceof ApiError ? error.message : '撤销失败')
  }
}

onMounted(() => loadClasses())
</script>

<template>
  <div class="page-wrap page-stack">
    <PageHeader
      eyebrow="管理端 · 班级与授权"
      title="班级归属与教师授权"
      description="班级名称与学年唯一，分组编码用于匹配评分规则的 group_code。学生只能归属一个班级；教师可授权多个班级，未授权班级一律返回 403。"
    >
      <template #actions>
        <el-button plain :icon="RefreshRight" :loading="loading" @click="loadClasses(undefined, false)">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreateClass">新建班级</el-button>
      </template>
    </PageHeader>

    <StatePanel v-if="loading" type="loading" title="正在加载班级列表" />
    <StatePanel v-else-if="loadError" type="error" title="班级列表加载失败" :description="loadError" @retry="loadClasses()" />
    <StatePanel
      v-else-if="classes.length === 0"
      type="empty"
      title="还没有班级"
      description="创建班级并设置分组编码后，可加入学生并授权教师。"
    >
      <el-button type="primary" :icon="Plus" @click="openCreateClass">新建班级</el-button>
    </StatePanel>

    <div v-else class="class-layout">
      <aside class="hc-card class-list">
        <div class="class-list__head">
          <strong>全部班级</strong>
          <span>{{ classes.length }} 个</span>
        </div>
        <button
          v-for="cls in classes"
          :key="cls.id"
          type="button"
          class="class-item"
          :class="{ 'class-item--active': cls.id === selectedId }"
          @click="selectClass(cls.id)"
        >
          <div class="class-item__title">
            <strong>{{ cls.name }}</strong>
            <span class="num">{{ cls.studentCount }} 人</span>
          </div>
          <p>{{ cls.academicYear }} · {{ cls.major || '未填写专业' }}</p>
          <div class="class-item__meta">
            <span class="mono">分组 {{ cls.groupCode }}</span>
            <span>{{ cls.teacherCount }} 名授权教师</span>
          </div>
        </button>
      </aside>

      <section class="hc-card class-detail">
        <StatePanel v-if="membersLoading && !membersData" type="loading" title="正在加载班级成员" />
        <StatePanel v-else-if="membersError" type="error" title="班级成员加载失败" :description="membersError" @retry="selectedId && loadMembers(selectedId)" />

        <template v-else-if="membersData && selectedClass">
          <div class="detail-head">
            <div>
              <div class="eyebrow"><span class="eyebrow__line"></span>班级档案</div>
              <h2>{{ membersData.classInfo.name }}</h2>
              <p>
                {{ membersData.classInfo.academicYear }} · {{ membersData.classInfo.major || '未填写专业' }} · 分组
                <code class="mono">{{ membersData.classInfo.groupCode }}</code> · 创建于 {{ formatDateTime(membersData.classInfo.createdAt) }}
              </p>
            </div>
            <el-button plain @click="openEditClass">编辑班级信息</el-button>
          </div>

          <div class="detail-stats">
            <div><span>班级学生</span><strong class="num">{{ membersData.classInfo.studentCount }}</strong></div>
            <div><span>授权教师</span><strong class="num">{{ membersData.classInfo.teacherCount }}</strong></div>
            <div><span>分组编码</span><strong class="mono detail-stats__code">{{ membersData.classInfo.groupCode }}</strong></div>
          </div>

          <div class="member-block">
            <div class="member-block__head">
              <div>
                <h3>班级学生</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="学生名单说明"
                  content="学生只能归属一个班级；移除后可使用“加入学生”重新分配。"
                />
                <div class="member-block__actions">
                  <el-button plain @click="openMemberImport">批量导入名单</el-button>
                  <el-button type="primary" plain :icon="Plus" @click="openAddMember('STUDENT')">加入学生</el-button>
                </div>
              </div>
            </div>

            <StatePanel v-if="studentMembers.length === 0" type="empty" compact title="班级暂无学生" description="请先在“账号管理”创建学生账号，再点击“加入学生”。" />
            <ul v-else class="member-list">
              <li v-for="member in studentMembers" :key="member.id">
                <span class="member-avatar">{{ member.displayName.slice(0, 1) }}</span>
                <div class="member-main">
                  <strong>{{ member.displayName }} <small class="mono">{{ member.login }}</small></strong>
                  <span>加入于 {{ formatDateTime(member.createdAt) }}</span>
                </div>
                <StatusTag :status="member.userEnabled ? 'ENABLED' : 'CLOSED'" :label="member.userEnabled ? '账号启用' : '账号停用'" />
                <el-button link type="danger" @click="handleRemoveStudent(member)">移除</el-button>
              </li>
            </ul>
          </div>

          <div class="member-block">
            <div class="member-block__head">
              <div>
                <h3>授权教师</h3>
              </div>
              <div class="section-head__side">
                <PageHelpTip
                  label="教师授权说明"
                  content="仅列出的教师可访问本班级的批次、成绩、报告与免测申请；授权即时生效。"
                />
                <el-button type="primary" plain :icon="Plus" @click="openAddMember('TEACHER')">授权教师</el-button>
              </div>
            </div>

            <StatePanel v-if="teacherMembers.length === 0" type="empty" compact title="暂无授权教师" description="未授权任何教师时，只有管理员可以访问该班级。" />
            <ul v-else class="member-list">
              <li v-for="member in teacherMembers" :key="member.id">
                <span class="member-avatar member-avatar--teacher">{{ member.displayName.slice(0, 1) }}</span>
                <div class="member-main">
                  <strong>{{ member.displayName }} <small class="mono">{{ member.login }}</small></strong>
                  <span>授权于 {{ formatDateTime(member.createdAt) }}</span>
                </div>
                <StatusTag :status="member.userEnabled ? 'ENABLED' : 'CLOSED'" :label="member.userEnabled ? '账号启用' : '账号停用'" />
                <el-button link type="danger" @click="handleRemoveTeacher(member)">撤销授权</el-button>
              </li>
            </ul>
          </div>
        </template>
      </section>
    </div>

    <!-- 新建/编辑班级 -->
    <el-dialog v-model="classDialog" :title="classMode === 'create' ? '新建班级' : '编辑班级信息'" width="min(520px, 94vw)" destroy-on-close>
      <div v-if="classError" class="dialog-error" role="alert">{{ classError }}</div>
      <el-form ref="classFormRef" :model="classForm" :rules="classRules" label-position="right" label-width="96px">
        <el-form-item label="班级名称" prop="name">
          <el-input v-model="classForm.name" maxlength="100" placeholder="例如：2025级 体育教育 1 班" />
        </el-form-item>
        <el-form-item label="学年" prop="academicYear">
          <el-input v-model="classForm.academicYear" maxlength="20" placeholder="例如：2026-2027" />
        </el-form-item>
        <el-form-item label="专业（可选）" prop="major">
          <el-input v-model="classForm.major" maxlength="100" placeholder="例如：体育教育" />
        </el-form-item>
        <el-form-item label="分组编码" prop="groupCode">
          <el-input v-model="classForm.groupCode" maxlength="30" placeholder="例如：DEMO" />
          <small class="form-hint">对应评分规则的 group_code；批次评分时按班级分组编码匹配规则，修改分组仅影响之后新建的体测记录。</small>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="classDialog = false">取消</el-button>
        <el-button type="primary" :loading="classSaving" @click="submitClass">{{ classMode === 'create' ? '创建班级' : '保存修改' }}</el-button>
      </template>
    </el-dialog>

    <!-- 添加成员 -->
    <el-dialog v-model="memberDialog" :title="memberKind === 'STUDENT' ? '加入学生' : '授权教师'" width="min(500px, 94vw)" destroy-on-close>
      <div class="dialog-hint">
        {{ memberKind === 'STUDENT'
          ? '仅列出尚未归属任何班级且已启用的学生账号。如需新增学生，请先前往“账号管理”创建。'
          : '仅列出已启用且尚未授权本班级的教师账号。教师可同时授权多个班级。' }}
      </div>
      <div v-if="memberError" class="dialog-error" role="alert">{{ memberError }}</div>
      <StatePanel
        v-if="memberCandidates.length === 0"
        type="empty"
        compact
        :title="memberKind === 'STUDENT' ? '暂无可加入的学生' : '暂无可授权的教师'"
        description="请先确认已在“账号管理”中创建对应角色的启用账号，或相关账号已在本班级/其他班级。"
      />
      <el-form v-else label-position="right" label-width="96px">
        <el-form-item :label="memberKind === 'STUDENT' ? '选择学生' : '选择教师'">
          <el-select v-model="memberUserId" filterable :placeholder="memberKind === 'STUDENT' ? '搜索姓名或账号' : '选择教师'" style="width: 100%">
            <el-option
              v-for="user in memberCandidates"
              :key="user.id"
              :label="`${user.displayName}（${user.login}）`"
              :value="user.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="memberDialog = false">取消</el-button>
        <el-button
          type="primary"
          :loading="memberSaving"
          :disabled="memberCandidates.length === 0"
          @click="submitAddMember"
        >
          {{ memberKind === 'STUDENT' ? '加入班级' : '确认授权' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 批量导入班级学生 -->
    <el-dialog v-model="memberImportVisible" title="批量导入班级学生" width="min(720px, 94vw)" destroy-on-close>
      <div class="dialog-hint">
        导入当前班级 <strong>{{ selectedClass?.name || '—' }}</strong>：每行一个登录名，首行表头可保留（自动识别），单次最多 500 行。
        仅匹配已存在且启用的学生账号，不创建账号；已在本班、归属其他班级、非学生、停用或文件内重复的行会被跳过并显示原因。
        先「预检（不写库）」，确认后再「导入有效行」。
      </div>
      <div v-if="memberImportError" class="dialog-error" role="alert">{{ memberImportError }}</div>
      <el-input
        v-model="memberImportContent"
        type="textarea"
        :rows="6"
        :placeholder="IMPORT_TEMPLATE"
        class="import-textarea"
        spellcheck="false"
      />
      <div class="import-actions">
        <el-button :loading="memberImportPreviewing" :disabled="!memberImportContent.trim()" @click="runMemberImportPreview">
          预检（不写库）
        </el-button>
      </div>
      <template v-if="memberImportPreview">
        <div class="import-summary">
          <span>共 {{ memberImportPreview.total }} 行</span>
          <el-tag size="small" type="success" effect="light">有效 {{ memberImportPreview.validCount }}</el-tag>
          <el-tag size="small" type="danger" effect="light">无效 {{ memberImportPreview.invalidCount }}</el-tag>
        </div>
        <el-table :data="memberImportPreview.rows" size="small" max-height="260" stripe>
          <el-table-column prop="line" label="行" width="56" />
          <el-table-column prop="login" label="登录名" min-width="140" show-overflow-tooltip />
          <el-table-column prop="displayName" label="姓名" min-width="110" show-overflow-tooltip />
          <el-table-column label="校验结果" min-width="220" show-overflow-tooltip>
            <template #default="{ row }">
              <el-tag v-if="row.valid" size="small" type="success" effect="light">通过</el-tag>
              <span v-else class="import-errors">{{ row.errors.join('；') }}</span>
            </template>
          </el-table-column>
        </el-table>
      </template>
      <template #footer>
        <el-button @click="memberImportVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="memberImportSubmitting"
          :disabled="!memberImportPreview || memberImportPreview.validCount === 0"
          @click="confirmMemberImport"
        >
          导入有效行
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.eyebrow__line {
  width: 22px;
  height: 2px;
  background: var(--color-primary);
  border-radius: var(--radius-xl);
}

.class-layout {
  display: grid;
  grid-template-columns: 290px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.class-list {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  position: sticky;
  top: 86px;
}

.class-list__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 8px 8px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.class-list__head strong {
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
  color: var(--color-text-secondary);
}

.class-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 11px 12px;
  border-radius: var(--radius-xl);
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: var(--color-text-primary);
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
}

.class-item:hover {
  background: var(--color-bg-muted);
  border-color: var(--color-border);
}

.class-item--active {
  background: var(--color-primary-soft);
  border-color: var(--color-primary-border);
}

.class-item__title {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.class-item__title strong {
  font-size: var(--text-sm);
  line-height: 1.5;
  font-weight: 600;
}

.class-item__title span {
  flex: none;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-primary-hover);
  background: var(--color-primary-soft);
  padding: 1px 7px;
  border-radius: var(--radius-xl);
  white-space: nowrap;
}

.class-item p {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.5;
}

.class-item__meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.class-detail {
  padding: 22px 24px 20px;
  min-height: 420px;
}

.detail-head {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.detail-head h2 {
  margin-top: 6px;
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: -0.02em;
}

.detail-head p {
  margin-top: 5px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.65;
}

.detail-head code {
  font-size: var(--text-2xs);
  background: var(--color-bg-muted);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);
}

.detail-stats {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--color-border);
}

.detail-stats div {
  flex: 1;
  min-width: 120px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 13px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.detail-stats span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.detail-stats strong {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-primary-hover);
  line-height: 1.2;
}

.detail-stats__code {
  font-size: var(--text-md) !important;
  letter-spacing: 0.04em;
}

.member-block {
  margin-top: 20px;
}

.member-block__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.member-block__head h3 {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.member-block__head p {
  margin-top: 2px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.member-block__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.member-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.member-list li {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
}

.member-avatar {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-xl);
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: var(--text-base);
}

.member-avatar--teacher {
  background: var(--color-info-soft);
  color: var(--color-info);
}

.member-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.45;
}

.member-main strong {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.member-main strong small {
  font-weight: 500;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  margin-left: 4px;
}

.member-main span {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.form-hint {
  display: block;
  margin-top: 4px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  line-height: 1.55;
}

.dialog-hint {
  margin-bottom: 13px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  line-height: 1.65;
  color: var(--color-text-tertiary);
}

.dialog-error {
  margin-bottom: 13px;
  padding: 10px 12px;
  border-radius: var(--radius-xl);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
  line-height: 1.6;
}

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
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  flex-wrap: wrap;
}

.import-errors {
  color: var(--color-danger);
  font-size: var(--text-xs);
}

@media (max-width: 960px) {
  .class-layout {
    grid-template-columns: 1fr;
  }
  .class-list {
    position: static;
    max-height: 300px;
    overflow-y: auto;
  }
}
</style>
