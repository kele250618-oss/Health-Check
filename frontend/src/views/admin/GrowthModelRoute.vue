<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getModelRoute, switchModelRoute, type ModelRouteState } from '@/api/growth'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/api/http'

const auth = useAuthStore()
const route = ref<ModelRouteState | null>(null)
const busy = ref(false)
const error = ref('')

async function update(key?: string) {
  if (auth.role !== 'ADMIN' || busy.value) return
  if (key && (!route.value?.externalEnabled || key === (route.value.selectedKey ?? 'auto'))) return
  busy.value = true
  error.value = ''
  try {
    route.value = key ? await switchModelRoute(key) : await getModelRoute()
    if (key) ElMessage.success('已切换至' + route.value.currentLabel)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '无法确认模型路由，请刷新重试'
    route.value = null
  } finally {
    busy.value = false
  }
}

onMounted(() => update())
</script>

<template>
  <section v-if="auth.role === 'ADMIN'" class="hc-card hc-card--padded growth-route">
    <div>
      <h3>成长模型路由</h3>
      <p>切换对当前实例全局生效并记录审计，重启后恢复自动路由。与下方扩展渠道独立。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="route">
        <strong>{{ route.currentLabel }}</strong>
        <p v-if="!route.externalEnabled">外部模型未启用</p>
        <p v-else-if="route.options.length <= 1">仅有自动路由，暂无可指定模型</p>
      </template>
    </div>
    <el-select v-if="route" aria-label="成长模型路由" :model-value="route.selectedKey ?? 'auto'"
      :disabled="busy || !route.externalEnabled || route.options.length <= 1" @change="update">
      <el-option v-for="opt in route.options" :key="opt.key" :value="opt.key" :label="opt.label" />
    </el-select>
    <el-button :loading="busy" @click="update()">刷新路由</el-button>
  </section>
</template>

<style scoped>
.growth-route { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.growth-route > div:first-child { flex: 1 1 300px; }
.growth-route p { font-size: 13px; margin: 6px 0; }
.growth-route .el-select { width: min(100%, 300px); }
</style>
