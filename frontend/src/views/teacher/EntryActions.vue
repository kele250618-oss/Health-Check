<script setup lang="ts">
import type { RosterRow } from '@/api/types'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ref } from 'vue'
import { applyForStudent } from '@/api/teacher'

const props = defineProps<{ row: RosterRow; batchId: number; closed: boolean; busy: boolean }>()
const emit = defineEmits<{ missing: [row: RosterRow, reason: string]; applied: []; 'open-exemptions': [] }>()
const applying = ref(false)

async function apply() {
  const { studentId, displayName } = props.row
  const batchId = props.batchId
  applying.value = true
  try {
    const { value } = await ElMessageBox.prompt('请填写免测原因（最多 500 字）', displayName + ' · 代申请免测', {
      inputType: 'textarea',
      inputValidator: text => (!!text?.trim() && text.trim().length <= 500) || '请填写 1 至 500 字的原因',
      confirmButtonText: '提交申请',
    })
    await applyForStudent(batchId, studentId, value.trim())
    ElMessage.success('免测申请已提交，等待审核')
    emit('applied')
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '申请失败')
  } finally {
    applying.value = false
  }
}
</script>

<template>
  <div v-if="row.exemptionStatus !== 'APPROVED' && (!row.testId || row.status === 'DRAFT')" class="attendance-actions">
    <el-button v-for="reason in ['因故', '无法测试']" :key="reason" link :disabled="busy || applying"
      @click="emit('missing', row, reason)">{{ reason }}</el-button>
    <el-button v-if="!closed && row.exemptionStatus !== 'PENDING'" link type="primary"
      :disabled="busy || applying" @click="apply">申请免测</el-button>
    <el-button link @click="emit('open-exemptions')">去免测审核</el-button>
  </div>
</template>

<style scoped>
.attendance-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.attendance-actions .el-button { margin: 0; }
</style>
