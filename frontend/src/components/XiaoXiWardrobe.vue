<script setup lang="ts">
import { computed } from 'vue'
import {
  assistantOutfits,
  normalizeAssistantOutfit,
  type AssistantOutfitId,
  type AssistantPatrolPreference,
} from '@/utils/assistantWardrobe'

/**
 * 小析桌宠的紧凑换装/散步控件（嵌入右键互动弹层）：
 * - 4 套预设：运动装 / 训练装 / 复习装 / 休息装（点击即换装并持久化）
 * - 配饰开关：头带、眼镜、睡帽、道具等轻量 SVG 叠加
 * - 桌面散步开关：宽屏默认在页面任意站位自由散步，窄屏默认停在页面右侧（不自动散步）
 * - 停靠到角落 / 隐藏小析
 * 仅操作前端偏好，不触碰业务数据与接口。
 */
const props = withDefaults(
  defineProps<{
    outfit: AssistantOutfitId | string
    accessories: boolean
    /** 当前是否处于散步模式（宽屏自动 / 用户显式开启）。 */
    patrol: boolean
    /** 用户偏好：null=自动，true=显式开启，false=显式关闭。 */
    patrolPreference?: AssistantPatrolPreference
    reducedMotion?: boolean
    hidden?: boolean
  }>(),
  {
    patrolPreference: null,
    reducedMotion: false,
    hidden: false,
  },
)

defineEmits<{
  (e: 'update:outfit', outfit: AssistantOutfitId | string): void
  (e: 'update:accessories', enabled: boolean): void
  (e: 'toggle-patrol'): void
  (e: 'dock'): void
  (e: 'hide'): void
}>()

const activeOutfit = computed(() => {
  const resolved = normalizeAssistantOutfit(props.outfit)
  return assistantOutfits.find((item) => item.id === resolved) ?? assistantOutfits[0]
})
/** 归一化后的当前套装 id；兼容 xiaoxiWardrobe 新 id（sport/casual/study/rest）与旧 legacy id。 */
const activeOutfitId = computed(() => activeOutfit.value.id)

const patrolNote = computed(() => {
  if (props.patrol) {
    if (props.reducedMotion) return '散步中 · 已按系统“减少动态效果”简化动态'
    return props.patrolPreference === true ? '页面任意位置自由散步' : '自动散步 · 页面任意位置均可'
  }
  if (props.reducedMotion) return '系统“减少动态效果”默认关闭，点击仍可手动开启散步'
  if (props.patrolPreference === false) return '已关闭 · 停在当前位置'
  return '小屏默认停在页面右侧，可随时开启散步'
})
</script>

<template>
  <section
    class="pet-wardrobe"
    aria-label="小析装扮与散步设置"
    @click.stop
    @pointerdown.stop
  >
    <header class="pet-wardrobe__head">
      <strong>小析装扮</strong>
      <span class="pet-wardrobe__hint">{{ activeOutfit.accessoryText }} · 自动保存</span>
    </header>

    <div class="pet-wardrobe__outfits" role="group" aria-label="选择套装">
      <button
        v-for="item in assistantOutfits"
        :key="item.id"
        type="button"
        class="pet-wardrobe__outfit"
        :class="{ 'is-active': item.id === activeOutfitId }"
        :aria-pressed="item.id === activeOutfitId"
        :data-outfit="item.id"
        :title="`${item.label} · ${item.hint}（${item.accessoryText}）`"
        @click="$emit('update:outfit', item.id)"
      >
        <span class="pet-wardrobe__dot" :style="{ background: item.accent }" aria-hidden="true">
          {{ item.shortLabel }}
        </span>
        <span class="pet-wardrobe__outfit-text">
          <strong>{{ item.label }}</strong>
          <small>{{ item.hint }}</small>
        </span>
      </button>
    </div>

    <div class="pet-wardrobe__rows">
      <button
        type="button"
        class="pet-wardrobe__row"
        role="switch"
        :aria-checked="accessories"
        aria-label="显示配饰"
        @click="$emit('update:accessories', !accessories)"
      >
        <span class="pet-wardrobe__row-label">
          配饰
          <small>头带 / 眼镜 / 睡帽 / 道具</small>
        </span>
        <span class="pet-wardrobe__switch" :class="{ 'is-on': accessories }" aria-hidden="true"><i></i></span>
      </button>
      <button
        type="button"
        class="pet-wardrobe__row"
        role="switch"
        :aria-checked="patrol"
        aria-label="桌面散步模式"
        :title="patrolNote"
        @click="$emit('toggle-patrol')"
      >
        <span class="pet-wardrobe__row-label">
          桌面散步
          <small>{{ patrolNote }}</small>
        </span>
        <span class="pet-wardrobe__switch" :class="{ 'is-on': patrol }" aria-hidden="true"><i></i></span>
      </button>
    </div>

    <div class="pet-wardrobe__actions">
      <button type="button" class="pet-wardrobe__action" @click="$emit('dock')">停靠到角落</button>
      <button type="button" class="pet-wardrobe__action" @click="$emit('hide')">隐藏小析</button>
    </div>
  </section>
</template>

<style scoped>
.pet-wardrobe {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 7px;
  border-top: 1px solid var(--color-border-light);
  cursor: default;
}

.pet-wardrobe__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.pet-wardrobe__head strong {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-primary);
}

.pet-wardrobe__hint {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pet-wardrobe__outfits {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}

.pet-wardrobe__outfit {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 6px 7px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.pet-wardrobe__outfit:hover {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.pet-wardrobe__outfit.is-active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.pet-wardrobe__outfit:focus-visible,
.pet-wardrobe__row:focus-visible,
.pet-wardrobe__action:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.pet-wardrobe__dot {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
}

.pet-wardrobe__outfit-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.pet-wardrobe__outfit-text strong {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
}

.pet-wardrobe__outfit-text small {
  font-size: var(--text-2xs);
  font-weight: 400;
  line-height: 1.3;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pet-wardrobe__rows {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pet-wardrobe__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 5px 7px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--motion-fast), color var(--motion-fast);
}

.pet-wardrobe__row:hover {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.pet-wardrobe__row-label {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
  min-width: 0;
  font-weight: 500;
}

.pet-wardrobe__row-label small {
  font-size: var(--text-2xs);
  font-weight: 400;
  color: var(--color-text-tertiary);
  overflow-wrap: anywhere;
}

.pet-wardrobe__switch {
  flex: none;
  position: relative;
  width: 28px;
  height: 16px;
  border-radius: var(--radius-pill);
  background: var(--color-border-strong);
  transition: background-color var(--motion-fast);
}

.pet-wardrobe__switch i {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--color-bg-surface);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform var(--motion-fast);
}

.pet-wardrobe__switch.is-on {
  background: var(--color-primary);
}

.pet-wardrobe__switch.is-on i {
  transform: translateX(12px);
}

.pet-wardrobe__actions {
  display: flex;
  gap: 5px;
}

.pet-wardrobe__action {
  flex: 1;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition:
    background-color var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.pet-wardrobe__action:hover {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

@media (prefers-reduced-motion: reduce) {
  .pet-wardrobe__outfit,
  .pet-wardrobe__row,
  .pet-wardrobe__action,
  .pet-wardrobe__switch,
  .pet-wardrobe__switch i {
    transition: none;
  }
}
</style>
