import { getCurrentInstance, onBeforeUnmount, onMounted, readonly, ref } from 'vue'
import {
  ASSISTANT_SKIN_STORAGE_KEY,
  DEFAULT_ASSISTANT_SKIN,
  loadAssistantSkin,
  normalizeAssistantSkin,
  saveAssistantSkin,
  type AssistantSkin,
} from '@/utils/assistant'

const skin = ref<AssistantSkin>(DEFAULT_ASSISTANT_SKIN)
let initialized = false
let mountedConsumers = 0

function handleStorageChange(event: StorageEvent) {
  if (event.key !== ASSISTANT_SKIN_STORAGE_KEY) return
  skin.value = loadAssistantSkin()
}

/**
 * 读取并初始化界面风格。普通调用只初始化一次；
 * 传入 force 时用于刷新缓存（测试或跨标签页偏好变更后的同步）。
 */
export function initializeAssistantSkin(force = false): AssistantSkin {
  if (!initialized || force) {
    skin.value = loadAssistantSkin()
    initialized = true
  }
  return skin.value
}

export function setAssistantSkin(next: AssistantSkin): void {
  initializeAssistantSkin()
  const normalized = normalizeAssistantSkin(next)
  skin.value = normalized
  saveAssistantSkin(normalized)
}

export function toggleAssistantSkin(): AssistantSkin {
  initializeAssistantSkin()
  const next: AssistantSkin = skin.value === 'default' ? 'cartoon' : 'default'
  setAssistantSkin(next)
  return next
}

/**
 * 全局单一界面风格状态。组件使用时监听 storage 事件同步其他标签页，
 * 最后一个使用者卸载后移除监听，避免测试或销毁后监听泄漏。
 */
export function useAssistantSkin() {
  initializeAssistantSkin()
  if (getCurrentInstance()) {
    onMounted(() => {
      mountedConsumers += 1
      if (mountedConsumers === 1 && typeof window !== 'undefined') {
        window.addEventListener('storage', handleStorageChange)
      }
    })
    onBeforeUnmount(() => {
      mountedConsumers = Math.max(0, mountedConsumers - 1)
      if (mountedConsumers === 0 && typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageChange)
      }
    })
  }
  return {
    skin: readonly(skin),
    setSkin: setAssistantSkin,
    toggleSkin: toggleAssistantSkin,
  }
}
