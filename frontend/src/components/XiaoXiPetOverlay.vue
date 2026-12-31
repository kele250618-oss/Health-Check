<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import XiaoXiPet from '@/components/XiaoXiPet.vue'
import XiaoXiPetLiving from '@/components/XiaoXiPetLiving.vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { XIAO_XI_PET_SCALE_MENU_OPTIONS } from '@/config/xiaoxiFrames'
import { XIAO_XI_FRAME_PRESETS, type XiaoXiFramePresetId } from '@/config/xiaoxiFrames64'
import type { AssistantMascotState, AssistantSkin } from '@/utils/assistant'
import type { AssistantPetScale } from '@/utils/assistantWardrobe'

/**
 * 小析桌宠悬浮层：无边框 fixed 容器（GPU translate3d + 持久化缩放）、悬停/摸摸头语音气泡、
 * 自定义右键菜单（打开对话 / 散步模式 / 休息模式 / 重设大小 / 隐藏 + 互动与换装 / 闹钟设定 / 最上层显示 / 运动休闲 / 穿搭与帧预设 / 停靠到角落）、
 * 轻量闹钟弹层与隐藏后的恢复入口。业务对话与完整分析仍由父级既有 AI 抽屉承载。
 */
const props = withDefaults(
  defineProps<{
    pet: XiaoXiPetApi
    /** 抽屉是否打开（打开时桌宠隐藏、散步暂停）。 */
    drawerOpen: boolean
    /** 互动/提醒弹层是否打开（打开时隐藏悬停 tooltip）。 */
    greetingOpen?: boolean
    skin: AssistantSkin
    /** 数据驱动的四态展示状态（待办 remind / 开心 happy / 休息 rest / 待机 idle）。 */
    mascotState: AssistantMascotState
  }>(),
  { greetingOpen: false },
)
const emit = defineEmits<{
  (e: 'open-main'): void
  (e: 'open-companion'): void
}>()

const pet = props.pet

// 拟真交互动画系统（Canvas 主视觉）：浏览器 Canvas 2D 可用时接管视觉；不可用/旧测试环境自动回退既有 DOM 精灵层。
const livingReady = ref(false)
function onLivingReady(supported: boolean): void {
  livingReady.value = Boolean(supported)
}

// ---------------------------------------------------------------- 桌宠 64 帧逐帧 PNG 渲染（XiaoXiPet.vue）
const scaleMenuOptions = XIAO_XI_PET_SCALE_MENU_OPTIONS
const framePresetOptions = XIAO_XI_FRAME_PRESETS
const currentFramePresetLabel = computed(
  () => XIAO_XI_FRAME_PRESETS.find((preset) => preset.id === pet.framePreset.value)?.label ?? '跟随状态',
)
const bubblePlacement = computed<'above' | 'below'>(() =>
  pet.visualPosition.value.y < 104 ? 'below' : 'above',
)

// ---------------------------------------------------------------- 右键菜单
const submenu = ref<'size' | 'preset' | 'outfit' | null>(null)
const menuEl = ref<HTMLElement | null>(null)
type TemplateRefEl = Element | ComponentPublicInstance | null
function bindMenu(el: TemplateRefEl): void {
  menuEl.value = el as HTMLElement | null
  pet.setMenuElement(menuEl.value)
}
function openMenu(event: MouseEvent): void {
  submenu.value = null
  pet.openMenu(event)
}
function closeMenu(): void {
  submenu.value = null
  pet.closeMenu()
}
function toggleSubmenu(name: 'size' | 'preset' | 'outfit'): void {
  submenu.value = submenu.value === name ? null : name
}
function runAction(action: 'main' | 'alarm' | 'patrol' | 'leisure' | 'rest' | 'top' | 'companion' | 'dock' | 'hide'): void {
  switch (action) {
    case 'main':
      closeMenu()
      emit('open-main')
      break
    case 'alarm':
      closeMenu()
      void pet.openAlarmDialog()
      break
    case 'patrol':
      pet.togglePatrolMode()
      closeMenu()
      break
    case 'leisure':
      pet.toggleLeisureMode()
      closeMenu()
      break
    case 'rest':
      pet.toggleRestMode()
      closeMenu()
      break
    case 'top':
      pet.toggleAlwaysOnTop()
      closeMenu()
      break
    case 'companion':
      closeMenu()
      emit('open-companion')
      break
    case 'dock':
      closeMenu()
      void pet.dockToCorner()
      break
    case 'hide':
      pet.hidePet()
      break
  }
}
function chooseScale(value: AssistantPetScale): void {
  pet.setScale(value)
  closeMenu()
}
/** 右键「切换穿搭」四套服装：运动装 / 训练装 / 复习装 / 休息装（规范 id 仍为 sport/casual/study/rest；v6 pack id training/review 作为兼容别名）。 */
const outfitMenuOptions = computed(() =>
  pet.outfits.map((item) => ({
    id: item.id,
    label: item.label,
    hint: item.hint,
  })),
)
function chooseOutfit(outfit: string): void {
  pet.setOutfit(outfit)
  closeMenu()
}
function chooseFramePreset(preset: XiaoXiFramePresetId): void {
  pet.setFramePreset(preset)
  closeMenu()
}
function onMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (submenu.value) submenu.value = null
    else closeMenu()
  }
}
watch(
  () => pet.menuOpen.value,
  (open) => {
    if (!open) {
      submenu.value = null
      return
    }
    submenu.value = null
    void nextTick(() => {
      const first = menuEl.value?.querySelector<HTMLButtonElement>('button[role="menuitem"]')
      first?.focus()
    })
  },
)
function onOpenCompanionKey(): void {
  closeMenu()
  emit('open-companion')
}

// ---------------------------------------------------------------- 闹钟弹层
const alarmMinutes = ref<number | null>(null)
const alarmTime = ref('')
const alarmLabel = ref('')
const alarmError = ref('')
const alarmDialogEl = ref<HTMLElement | null>(null)
const ALARM_PRESETS = [5, 15, 30, 60] as const
const notificationNote = computed(() => {
  switch (pet.notificationState.value) {
    case 'granted':
      return '到点将同时发送浏览器通知与页内气泡。'
    case 'denied':
      return '浏览器通知已被拒绝，将在页内小析气泡提醒。'
    case 'unsupported':
      return '当前浏览器不支持系统通知，将在页内小析气泡提醒。'
    default:
      return '开启闹钟时会请求浏览器通知权限；未授权则在页内小析气泡提醒。'
  }
})
function bindAlarmDialog(el: TemplateRefEl): void {
  alarmDialogEl.value = el as HTMLElement | null
  pet.setAlarmDialogElement(alarmDialogEl.value)
}
watch(
  () => pet.alarmDialogOpen.value,
  (open) => {
    if (!open) return
    alarmError.value = ''
    const current = pet.alarm.value
    alarmMinutes.value = current?.minutes ?? null
    alarmTime.value = current?.time ?? ''
    alarmLabel.value = current?.label ?? ''
  },
)
function choosePreset(minutes: number): void {
  alarmMinutes.value = alarmMinutes.value === minutes ? null : minutes
  if (alarmMinutes.value !== null) alarmTime.value = ''
  alarmError.value = ''
}
function onAlarmTimeInput(event: Event): void {
  alarmTime.value = (event.target as HTMLInputElement).value || ''
  if (alarmTime.value) alarmMinutes.value = null
  alarmError.value = ''
}
function onAlarmLabelInput(event: Event): void {
  alarmLabel.value = (event.target as HTMLInputElement).value || ''
}
async function saveAlarm(): Promise<void> {
  alarmError.value = ''
  if (alarmMinutes.value === null && !alarmTime.value) {
    alarmError.value = '请选择倒计时时长，或填写一个提醒时间。'
    return
  }
  // 不阻塞保存：先落闹钟；浏览器通知权限异步请求，未授权则走页内气泡。
  void pet.requestNotificationPermission().catch(() => undefined)
  const label = alarmLabel.value.trim()
  const saved = alarmMinutes.value !== null
    ? pet.setAlarmInMinutes(alarmMinutes.value, label)
    : pet.setAlarmAtTime(alarmTime.value, label)
  if (!saved) {
    alarmError.value = '提醒时间格式不正确，请重新选择（HH:mm）。'
    return
  }
  pet.closeAlarmDialog()
}
function cancelAlarm(): void {
  pet.clearAlarm()
  alarmError.value = ''
}
function closeAlarm(): void {
  pet.closeAlarmDialog()
}

// ---------------------------------------------------------------- FAB 绑定 / 点击事件
const fabRef = ref<HTMLButtonElement | null>(null)
function bindFab(el: TemplateRefEl): void {
  fabRef.value = el as HTMLButtonElement | null
  pet.setFabElement(fabRef.value)
}
function onClick(event: MouseEvent): void {
  pet.onClick(event)
}
</script>

<template>
  <div
    class="xiaoxi-pet-overlay"
    :class="{ 'xiaoxi-pet-overlay--top': pet.alwaysOnTop.value }"
    :data-pet-state="pet.state.value"
    :data-pet-frame="pet.frame.value"
    :data-pet-sprite="pet.overlayState.value"
    :data-activity-mode="pet.activityMode.value ?? 'none'"
  >
    <!-- 桌面散步专属安全停靠栏：仅桌宠仍在默认底部停靠栏巡逻时出现；被拖到其他高度自由悬浮或收回侧边栏/隐藏后释放 -->
    <div v-if="pet.patrolMode.value && pet.patrolDockedAtBottom?.value !== false && !pet.hidden.value && !pet.edgeTab.value" class="xiaoxi-pet-dock" aria-hidden="true">
      <span class="xiaoxi-pet-dock__rail"></span>
    </div>

    <!-- 拟真交互动画系统：全视口透明 Canvas 主视觉（pointer-events:none；命中/菜单/气泡仍由下方既有 FAB 与浮层承担） -->
    <XiaoXiPetLiving :pet="pet" :drawer-open="drawerOpen" @visual-ready="onLivingReady" />

    <!-- 无边框悬浮桌宠：透明命中层（position: fixed + translate3d + 持久化缩放）；Canvas 可用时旧 DOM 精灵隐藏为降级层 -->
    <button
      v-show="!drawerOpen && (!pet.hidden.value || pet.edgeTab.value)"
      :ref="bindFab"
      type="button"
      class="xiaoxi-fab"
      :class="[
        pet.fabClassNames.value,
        {
          'xiaoxi-fab--open': drawerOpen,
          'xiaoxi-fab--pet': skin === 'cartoon',
          'xiaoxi-fab--greeting-open': greetingOpen,
          'xiaoxi-fab--menu-open': pet.menuOpen.value,
          'xiaoxi-fab--living': livingReady,
          'xiaoxi-fab--lifted': Boolean(pet.lifted?.value),
        },
        `xiaoxi-skin--${skin}`,
      ]"
      :data-xiaoxi-skin="skin"
      :data-pet-state="pet.state.value"
      :data-pet-frame="pet.frame.value"
      :data-patrol-state="pet.patrolState.value"
      :data-patrol-frame="pet.walkFrameKey.value"
      :data-patrol-baked-facing="pet.patrolDomBakedFacing?.value ?? ''"
      :data-pet-sprite="pet.overlayState.value"
      :data-activity-mode="pet.activityMode.value ?? 'none'"
      :data-behavior-state="pet.behaviorState.value"
      :data-behavior-action="pet.behaviorAction.value ?? ''"
      :data-pet-outfit="pet.outfit.value"
      :data-outfit-label="pet.outfitConfig.value.label"
      :data-direction="pet.direction.value < 0 ? 'left' : 'right'"
      :data-scale="pet.scale.value"
      :data-patrol-idle="pet.patrolIdle.value ? 'true' : 'false'"
      :data-pet-x="pet.visualPosition.value.x"
      :data-pet-y="pet.visualPosition.value.y"
      :data-lifted="pet.lifted?.value ? 'true' : 'false'"
      :data-lift-frame="pet.liftFrameKey?.value ?? 'lifted_1'"
      :data-lift-falling="pet.liftFalling?.value ? 'true' : 'false'"
      draggable="false"
      :style="pet.fabStyle.value"
      :aria-expanded="drawerOpen"
      aria-controls="xiaoxi-panel"
      :aria-label="pet.edgeTab.value ? '向左拖出小析精灵，或点击打开小析助手' : '打开小析助手'"
      aria-keyshortcuts="Shift+F10 ArrowUp"
      :aria-haspopup="!pet.edgeTab.value ? 'menu' : undefined"
      @contextmenu.prevent="openMenu"
      @keydown.shift.f10.prevent="onOpenCompanionKey"
      @keydown.up.prevent="onOpenCompanionKey"
      @click="onClick"
      @dragstart.prevent
      @pointerdown="pet.onPointerDown"
      @touchend="pet.onTouchEnd"
      @mouseenter="pet.onHoverStart"
      @mouseleave="pet.onHoverEnd"
      @focus="pet.onFocus"
      @blur="pet.onBlur"
    >
      <span v-if="!pet.edgeTab.value" class="xiaoxi-fab__mascot">
        <XiaoXiPet
          v-if="!livingReady"
          :frame="pet.patrolDomFrame.value"
          :frame-src="pet.patrolDomFrameSrc.value"
          :baked-facing="pet.patrolDomBakedFacing?.value ?? null"
          :anchor-offset-x="pet.patrolDomAnchorOffsetX?.value ?? 0"
          :direction="pet.patrolDomDirection?.value ?? (pet.direction.value < 0 ? 'left' : 'right')"
          :dragging="pet.dragging.value"
          :landing="pet.landing.value"
          :waking="pet.waking.value"
          :reduced-motion="pet.reducedMotion.value"
          :bubble-visible="false"
          :skin="skin"
          :outfit="pet.outfit.value"
          :accessories="pet.accessoriesEnabled.value"
          enable-wave
        />
      </span>
      <span class="xiaoxi-fab__label">小析</span>
    </button>

    <!-- 悬停 / 摸摸头 / 闹钟语音气泡：固定在桌宠侧边/停靠带内，由 useXiaoXiPet 钳制在视口内，不随桌宠缩放裁切。 -->
    <div
      v-if="!pet.edgeTab.value && pet.bubbleVisible.value && (!pet.hidden.value || (drawerOpen && ['chat', 'greet', 'pat'].includes(pet.bubbleKind.value)))"
      class="xiaoxi-pet-bubble"
      :class="`xiaoxi-pet-bubble--${pet.bubbleKind.value}`"
      :style="pet.bubbleStyle.value"
      :data-kind="pet.bubbleKind.value"
      role="status"
      aria-live="polite"
    >
      <span class="xiaoxi-pet-bubble__mark" aria-hidden="true">✦</span>
      <span class="xiaoxi-pet-bubble__text">{{ pet.bubbleText.value }}</span>
    </div>

    <!-- 自定义右键菜单：outside click / Esc / scroll 关闭（由 useXiaoXiPet 统一监听） -->
    <Transition name="xiaoxi-menu">
      <div
        v-if="pet.menuOpen.value"
        :ref="bindMenu"
        class="xiaoxi-pet-menu"
        :style="{ left: `${pet.menuX.value}px`, top: `${pet.menuY.value}px` }"
        role="menu"
        aria-label="小析桌宠菜单"
        tabindex="-1"
        @contextmenu.prevent
        @keydown="onMenuKeydown"
      >
        <button type="button" class="xiaoxi-pet-menu__item" role="menuitem" data-action="main" @click="runAction('main')">
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">◈</span>
          <span class="xiaoxi-pet-menu__label">打开对话</span>
          <span class="xiaoxi-pet-menu__hint">打开 / 切换 AI 抽屉</span>
        </button>

        <button type="button" class="xiaoxi-pet-menu__item" role="menuitem" data-action="alarm" @click="runAction('alarm')">
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">⏰</span>
          <span class="xiaoxi-pet-menu__label">闹钟设定</span>
          <span class="xiaoxi-pet-menu__hint">
            {{ pet.alarm.value ? `${pet.alarm.value.time}${pet.alarm.value.label ? ' · ' + pet.alarm.value.label : ''}` : '轻量提醒' }}
          </span>
        </button>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitem"
          data-action="size"
          aria-haspopup="menu"
          :aria-expanded="submenu === 'size'"
          @click="toggleSubmenu('size')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">⤢</span>
          <span class="xiaoxi-pet-menu__label">重设大小</span>
          <span class="xiaoxi-pet-menu__hint">{{ pet.scale.value }}× ▸</span>
        </button>
        <div v-if="submenu === 'size'" class="xiaoxi-pet-menu__sub" role="group" aria-label="选择桌宠大小">
          <button
            v-for="option in scaleMenuOptions"
            :key="option"
            type="button"
            class="xiaoxi-pet-menu__sub-item"
            :class="{ 'is-active': pet.scale.value === option }"
            :aria-pressed="pet.scale.value === option"
            :data-scale="option"
            @click="chooseScale(option)"
          >
            <span>{{ option }}×</span>
            <small>{{ option === 1 ? '默认' : option < 1 ? '小巧' : '大号' }}</small>
            <span v-if="pet.scale.value === option" class="xiaoxi-pet-menu__check" aria-hidden="true">✓</span>
          </button>
        </div>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitemcheckbox"
          data-action="patrol"
          :aria-checked="pet.patrolMode.value && pet.activityMode.value === null"
          @click="runAction('patrol')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">🚶</span>
          <span class="xiaoxi-pet-menu__label">散步模式</span>
          <span class="xiaoxi-pet-menu__hint">
            {{
              pet.patrolMode.value && pet.activityMode.value === null
                ? '开'
                : pet.reducedMotion.value
                  ? '减少动态中·点击可开'
                  : '关'
            }}
          </span>
          <span class="xiaoxi-pet-menu__check" aria-hidden="true">{{ pet.patrolMode.value && pet.activityMode.value === null ? '✓' : '' }}</span>
        </button>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitem"
          data-action="outfit"
          aria-haspopup="menu"
          :aria-expanded="submenu === 'outfit'"
          @click="toggleSubmenu('outfit')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">👕</span>
          <span class="xiaoxi-pet-menu__label">切换穿搭</span>
          <span class="xiaoxi-pet-menu__hint">{{ pet.outfitConfig.value.label }} ▸</span>
        </button>
        <div
          v-if="submenu === 'outfit'"
          class="xiaoxi-pet-menu__sub xiaoxi-pet-menu__sub--presets"
          role="group"
          aria-label="选择小析穿搭"
        >
          <button
            v-for="item in outfitMenuOptions"
            :key="item.id"
            type="button"
            class="xiaoxi-pet-menu__sub-item xiaoxi-pet-menu__outfit"
            :class="{ 'is-active': pet.outfit.value === item.id }"
            :aria-pressed="pet.outfit.value === item.id"
            :data-outfit="item.id"
            @click="chooseOutfit(item.id)"
          >
            <span>{{ item.label }}</span>
            <small>{{ item.hint }}</small>
            <span v-if="pet.outfit.value === item.id" class="xiaoxi-pet-menu__check" aria-hidden="true">✓</span>
          </button>
        </div>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitemcheckbox"
          data-action="leisure"
          :aria-checked="pet.activityMode.value === 'leisure'"
          @click="runAction('leisure')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">🥤</span>
          <span class="xiaoxi-pet-menu__label">运动休闲</span>
          <span class="xiaoxi-pet-menu__hint">
            {{ pet.activityMode.value === 'leisure' ? '补水放松中' : '喝口水、拉伸一下' }}
          </span>
          <span class="xiaoxi-pet-menu__check" aria-hidden="true">{{ pet.activityMode.value === 'leisure' ? '✓' : '' }}</span>
        </button>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitemcheckbox"
          data-action="rest"
          :aria-checked="pet.activityMode.value === 'rest'"
          @click="runAction('rest')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">🌙</span>
          <span class="xiaoxi-pet-menu__label">休息模式</span>
          <span class="xiaoxi-pet-menu__hint">
            {{ pet.activityMode.value === 'rest' ? '小析盖好被子睡着了' : '拿出被子睡觉 · 呼吸与 zzZ' }}
          </span>
          <span class="xiaoxi-pet-menu__check" aria-hidden="true">{{ pet.activityMode.value === 'rest' ? '✓' : '' }}</span>
        </button>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitemcheckbox"
          data-action="top"
          :aria-checked="pet.alwaysOnTop.value"
          @click="runAction('top')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">⇪</span>
          <span class="xiaoxi-pet-menu__label">最上层显示</span>
          <span class="xiaoxi-pet-menu__hint">{{ pet.alwaysOnTop.value ? '置顶' : '普通' }}</span>
          <span class="xiaoxi-pet-menu__check" aria-hidden="true">{{ pet.alwaysOnTop.value ? '✓' : '' }}</span>
        </button>

        <button
          type="button"
          class="xiaoxi-pet-menu__item"
          role="menuitem"
          data-action="preset"
          aria-haspopup="menu"
          :aria-expanded="submenu === 'preset'"
          @click="toggleSubmenu('preset')"
        >
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">🎬</span>
          <span class="xiaoxi-pet-menu__label">穿搭与帧预设</span>
          <span class="xiaoxi-pet-menu__hint">{{ currentFramePresetLabel }} ▸</span>
        </button>
        <div
          v-if="submenu === 'preset'"
          class="xiaoxi-pet-menu__sub xiaoxi-pet-menu__sub--presets"
          role="group"
          aria-label="选择小析动作帧预设"
        >
          <div class="xiaoxi-pet-menu__group-label">动作帧预设</div>
          <button
            v-for="preset in framePresetOptions"
            :key="preset.id"
            type="button"
            class="xiaoxi-pet-menu__sub-item"
            :class="{ 'is-active': pet.framePreset.value === preset.id }"
            :aria-pressed="pet.framePreset.value === preset.id"
            :data-preset="preset.id"
            @click="chooseFramePreset(preset.id)"
          >
            <span>{{ preset.label }}</span>
            <small>{{ preset.description }}</small>
            <span v-if="pet.framePreset.value === preset.id" class="xiaoxi-pet-menu__check" aria-hidden="true">✓</span>
          </button>
        </div>

        <div class="xiaoxi-pet-menu__divider" role="separator"></div>

        <button type="button" class="xiaoxi-pet-menu__item" role="menuitem" data-action="companion" @click="runAction('companion')">
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">✦</span>
          <span class="xiaoxi-pet-menu__label">互动与换装</span>
          <span class="xiaoxi-pet-menu__hint">摸摸头 / 日程 / 天气 / 达标 / 套装</span>
        </button>
        <button type="button" class="xiaoxi-pet-menu__item" role="menuitem" data-action="dock" @click="runAction('dock')">
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">⌂</span>
          <span class="xiaoxi-pet-menu__label">停靠到角落</span>
          <span class="xiaoxi-pet-menu__hint">右下安全区</span>
        </button>
        <button type="button" class="xiaoxi-pet-menu__item" role="menuitem" data-action="hide" @click="runAction('hide')">
          <span class="xiaoxi-pet-menu__icon" aria-hidden="true">—</span>
          <span class="xiaoxi-pet-menu__label">隐藏</span>
          <span class="xiaoxi-pet-menu__hint">收进右侧边栏</span>
        </button>
      </div>
    </Transition>

    <!-- 轻量闹钟设定弹层 -->
    <Transition name="xiaoxi-fade">
      <div
        v-if="pet.alarmDialogOpen.value"
        class="xiaoxi-pet-alarm-backdrop"
        @click.self="closeAlarm"
      >
        <section
          :ref="bindAlarmDialog"
          class="xiaoxi-pet-alarm"
          role="dialog"
          aria-modal="true"
          aria-label="小析闹钟设定"
          @click.stop
          @keydown.esc.prevent.stop="closeAlarm"
        >
          <header class="xiaoxi-pet-alarm__head">
            <div>
              <span class="xiaoxi-pet-alarm__eyebrow">小析提醒</span>
              <h3>闹钟设定</h3>
            </div>
            <button type="button" class="xiaoxi-pet-alarm__close" aria-label="关闭闹钟设定" @click="closeAlarm">×</button>
          </header>

          <p class="xiaoxi-pet-alarm__note">轻量单次提醒：到点后由浏览器通知 + 小析页内气泡提示；完整训练/成绩提醒仍在主抽屉内。</p>

          <div v-if="pet.alarm.value" class="xiaoxi-pet-alarm__current" role="status">
            <strong>当前闹钟：{{ pet.alarm.value.time }}{{ pet.alarm.value.label ? ` · ${pet.alarm.value.label}` : '' }}</strong>
            <span>{{ pet.alarmText.value }}</span>
          </div>

          <fieldset class="xiaoxi-pet-alarm__group">
            <legend>倒计时</legend>
            <div class="xiaoxi-pet-alarm__presets">
              <button
                v-for="minutes in ALARM_PRESETS"
                :key="minutes"
                type="button"
                class="xiaoxi-pet-alarm__preset"
                :class="{ 'is-active': alarmMinutes === minutes }"
                :aria-pressed="alarmMinutes === minutes"
                :data-minutes="minutes"
                @click="choosePreset(minutes)"
              >
                {{ minutes }} 分钟后
              </button>
            </div>
          </fieldset>

          <label class="xiaoxi-pet-alarm__field">
            <span>或指定时间</span>
            <input type="time" :value="alarmTime" aria-label="指定提醒时间" @input="onAlarmTimeInput" />
          </label>
          <label class="xiaoxi-pet-alarm__field">
            <span>提醒内容（可选，最多 40 字）</span>
            <input
              type="text"
              :value="alarmLabel"
              maxlength="40"
              placeholder="例如：起来活动一下、喝口水"
              aria-label="提醒内容"
              @input="onAlarmLabelInput"
            />
          </label>

          <p class="xiaoxi-pet-alarm__permission" :data-permission="pet.notificationState.value">{{ notificationNote }}</p>
          <p v-if="alarmError" class="xiaoxi-pet-alarm__error" role="alert">{{ alarmError }}</p>

          <footer class="xiaoxi-pet-alarm__actions">
            <button v-if="pet.alarm.value" type="button" class="xiaoxi-pet-alarm__btn" data-action="alarm-clear" @click="cancelAlarm">
              取消闹钟
            </button>
            <button type="button" class="xiaoxi-pet-alarm__btn" @click="closeAlarm">关闭</button>
            <button type="button" class="xiaoxi-pet-alarm__btn xiaoxi-pet-alarm__btn--primary" data-action="alarm-save" @click="saveAlarm">
              开启闹钟
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.xiaoxi-pet-overlay {
  --xiaoxi-pet-dock-h: 112px;
  position: fixed;
  inset: 0;
  pointer-events: none;
}

.xiaoxi-fab,
.xiaoxi-pet-menu,
.xiaoxi-pet-alarm-backdrop {
  pointer-events: auto;
}

/* 桌面散步安全停靠栏：固定底部 112px，主内容通过 body.assistant-patrol-on 让出同等高度。 */
.xiaoxi-pet-dock {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: var(--xiaoxi-pet-dock-h);
  z-index: 0;
  pointer-events: none;
  /* 停靠栏主体保持与页面同色不透明（仅顶部 10px 轻微过渡），避免滚动内容/表单文字透进停靠栏，
     让桌宠始终视觉上落在停靠栏内而不是“飘在表单文字上方”。 */
  background: linear-gradient(
    to top,
    var(--color-bg-page) 0%,
    var(--color-bg-page) calc(100% - 10px),
    color-mix(in srgb, var(--color-bg-page) 88%, transparent) 100%
  );
}

.xiaoxi-pet-dock__rail {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 7px;
  height: 1px;
  border-radius: 1px;
  background: linear-gradient(90deg, transparent 0%, var(--color-border) 8%, var(--color-border) 92%, transparent 100%);
  opacity: 0.9;
}

/* 无边框悬浮桌宠：translate3d(x,y,0) + scale 定位/缩放（GPU 合成）；底边对齐地面基线。 */
.xiaoxi-fab {
  position: fixed;
  z-index: 2;
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  width: 96px;
  height: 96px;
  padding: 0;
  box-sizing: border-box;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--color-text-primary);
  box-shadow: none;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
  -webkit-tap-highlight-color: transparent;
  font: inherit;
  will-change: transform;
  transition:
    opacity var(--motion-fast),
    background-color var(--motion-fast),
    border-color var(--motion-fast);
}

/* 新版 Rig 精灵视觉高度 128px、透明命中框 96px；向上补 36px 命中区，保证点/拖头部也能抓住小人。 */
.xiaoxi-fab--living:not(.xiaoxi-fab--edge)::before {
  content: '';
  position: absolute;
  left: -16px;
  right: -16px;
  top: -38px;
  bottom: -2px;
}

/* Canvas 拟真主视觉启用时：隐藏既有 64 帧 DOM 精灵（保留为无障碍/降级回退层），透明 FAB 仅作指针命中/菜单锚点。 */
.xiaoxi-fab--living:not(.xiaoxi-fab--edge) .xiaoxi-fab__mascot,
.xiaoxi-fab--living:not(.xiaoxi-fab--edge) .xiaoxi-fab__label {
  opacity: 0;
  pointer-events: none;
}

.xiaoxi-fab--edge {
  width: 18px;
  height: 56px;
  box-sizing: border-box;
  border: 1px solid var(--color-primary-border);
  border-right: 0;
  border-radius: 9px 0 0 9px;
  background: var(--color-bg-surface);
  background: color-mix(in srgb, var(--color-bg-surface) 56%, transparent);
  -webkit-backdrop-filter: blur(10px) saturate(1.15);
  backdrop-filter: blur(10px) saturate(1.15);
  color: var(--color-primary);
  opacity: 0.94;
  box-shadow: -3px 3px 12px rgba(16, 48, 42, 0.14);
  cursor: ns-resize;
  animation: xiaoxi-edge-tab-in 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

/* 侧边标签居中的细握把，让收窄后的“侧边栏”仍易辨认（不拦截指针）。 */
.xiaoxi-fab--edge::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 16px;
  bottom: 16px;
  width: 3px;
  border-radius: 2px;
  background: var(--color-primary);
  opacity: 0.42;
  transform: translateX(-50%);
  pointer-events: none;
}

@keyframes xiaoxi-edge-tab-in {
  from {
    opacity: 0;
    transform: translateX(10px);
  }
  to {
    opacity: 0.94;
    transform: translateX(0);
  }
}

.xiaoxi-fab--dragging,
.xiaoxi-fab--lifted {
  cursor: grabbing;
  transition: none;
}

.xiaoxi-fab--patrol:not(.xiaoxi-fab--dragging):not(.xiaoxi-fab--edge) {
  /* 巡逻位移由 translate3d 逐帧推进，不做过渡以免拖影；仅保留透明度过渡。 */
  transition: opacity var(--motion-fast);
}

.xiaoxi-fab--reacting:not(.xiaoxi-fab--edge):not(.xiaoxi-fab--pet) .xiaoxi-fab__mascot {
  animation: xiaoxi-pat-hop 640ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

.xiaoxi-fab--pet-sleep:not(.xiaoxi-fab--edge) .xiaoxi-fab__mascot {
  opacity: 0.86;
}

@keyframes xiaoxi-pat-hop {
  0% {
    translate: 0 0;
  }
  35% {
    translate: 0 -7px;
  }
  65% {
    translate: 0 1px;
  }
  100% {
    translate: 0 0;
  }
}

.xiaoxi-fab--edge:hover,
.xiaoxi-fab--edge:focus-visible {
  opacity: 1;
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  background: color-mix(in srgb, var(--color-primary-soft) 72%, transparent);
  box-shadow: -4px 4px 14px rgba(16, 48, 42, 0.2);
}

.xiaoxi-fab:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

/* 按压反馈只作用于内部精灵，不缩放整颗命中按钮：FAB 用 transform: translate3d 位移且 origin 为左上，
   对按钮本身叠加 scale 会把位移一起缩放，pointerdown 时按钮从光标下移走，pointerup/click 落到页面空白处导致散步时点不开。 */
.xiaoxi-fab:not(.xiaoxi-fab--edge):active .xiaoxi-fab__mascot {
  scale: 0.96;
}

/* 普通桌宠悬停/聚焦不显示名字+套装气泡；仅收起后的侧边箭头保留“展开AI助手”提示。 */
.xiaoxi-fab::after {
  content: none;
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translate(-50%, 4px);
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: var(--color-text-primary);
  color: var(--color-bg-surface);
  font-size: var(--text-2xs);
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition:
    opacity var(--motion-fast),
    transform var(--motion-fast);
}

.xiaoxi-fab:not(.xiaoxi-fab--dragging):hover::after,
.xiaoxi-fab:focus-visible::after {
  opacity: 1;
  transform: translate(-50%, 0);
}

/* 收回后的侧边标签：tooltip 改到左侧并垂直居中，避免贴右缘被裁剪；文案改为“展开AI助手”。 */
.xiaoxi-fab--edge::after {
  content: '展开AI助手';
  left: auto;
  right: calc(100% + 8px);
  bottom: 50%;
  transform: translate(6px, 50%);
}

.xiaoxi-fab--edge:not(.xiaoxi-fab--dragging):hover::after,
.xiaoxi-fab--edge:focus-visible::after {
  opacity: 1;
  transform: translate(0, 50%);
}

.xiaoxi-fab--greeting-open::after,
.xiaoxi-fab--menu-open::after {
  display: none;
}

.xiaoxi-fab.xiaoxi-skin--cartoon .xiaoxi-fab__mascot {
  width: 100%;
  height: 100%;
  transform: translateY(-4%) scale(1.08);
  transition: transform 180ms ease-out;
}

.xiaoxi-fab.xiaoxi-skin--cartoon:hover .xiaoxi-fab__mascot {
  transform: translateY(-6%) rotate(-5deg) scale(1.13);
}

.xiaoxi-fab.xiaoxi-skin--cartoon.xiaoxi-fab--dragging .xiaoxi-fab__mascot {
  transform: translateY(-6%) rotate(7deg) scale(1.08);
}

.xiaoxi-fab.xiaoxi-skin--cartoon.xiaoxi-fab--pet.xiaoxi-fab--dragging .xiaoxi-fab__mascot {
  transform: translateY(-4%) scale(1.1);
}

.xiaoxi-fab.xiaoxi-skin--cartoon.xiaoxi-fab--pet:hover .xiaoxi-fab__mascot {
  transform: translateY(-5%) scale(1.1);
}

.xiaoxi-fab__mascot {
  flex: none;
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  width: 84px;
  height: 84px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.xiaoxi-fab__label {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* 悬停/摸摸头 happy 时的柔光腮红：叠在 12 帧角色双颊上，不拦截点击。 */
.xiaoxi-pet-blush {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
}

.xiaoxi-pet-blush i {
  position: absolute;
  top: 33%;
  width: 15%;
  height: 7.5%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 128, 140, 0.8) 0%, rgba(255, 128, 140, 0) 72%);
  filter: blur(0.3px);
}

.xiaoxi-pet-blush i:first-child {
  left: 24%;
}

.xiaoxi-pet-blush i:last-child {
  right: 24%;
}

/* 语音气泡：位于桌宠侧边/停靠带内，由 useXiaoXiPet 钳制在视口内。 */
.xiaoxi-pet-bubble {
  position: fixed;
  z-index: 39;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  max-width: min(232px, calc(100vw - 24px));
  padding: 8px 11px;
  box-sizing: border-box;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: 1.55;
  overflow-wrap: anywhere;
  pointer-events: none;
}

.xiaoxi-pet-bubble--alarm {
  border-color: var(--color-warning-border, var(--color-primary-border));
}

.xiaoxi-pet-bubble__mark {
  flex: none;
  color: var(--color-primary);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.xiaoxi-pet-bubble__text {
  min-width: 0;
}

/* ------------------------------- 自定义右键菜单 ------------------------------- */
.xiaoxi-pet-menu {
  position: fixed;
  z-index: 42;
  min-width: 224px;
  max-width: min(272px, calc(100vw - 16px));
  max-height: calc(100vh - 16px);
  overflow-y: auto;
  padding: 6px;
  box-sizing: border-box;
  border: 1px solid var(--color-hairline, var(--color-border));
  border-radius: var(--radius-lg);
  background: var(--color-bg-surface);
  background: var(--color-bg-glass-strong, var(--color-bg-surface));
  box-shadow: var(--shadow-popover);
  backdrop-filter: blur(16px) saturate(1.12);
  -webkit-backdrop-filter: blur(16px) saturate(1.12);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  cursor: default;
}

.xiaoxi-pet-menu__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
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

.xiaoxi-pet-menu__item:hover,
.xiaoxi-pet-menu__item:focus-visible {
  background: var(--color-primary-soft);
  color: var(--color-primary);
  outline: none;
}

.xiaoxi-pet-menu__item:focus-visible {
  box-shadow: inset 0 0 0 1px var(--color-primary-border);
}

.xiaoxi-pet-menu__icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  font-size: 13px;
  line-height: 1;
  color: var(--color-primary);
}

.xiaoxi-pet-menu__label {
  flex: none;
  font-weight: 500;
  color: var(--color-text-primary);
}

.xiaoxi-pet-menu__item:hover .xiaoxi-pet-menu__label,
.xiaoxi-pet-menu__item:focus-visible .xiaoxi-pet-menu__label {
  color: var(--color-primary);
}

.xiaoxi-pet-menu__hint {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.xiaoxi-pet-menu__check {
  flex: none;
  width: 14px;
  color: var(--color-primary);
  font-weight: 700;
  text-align: center;
}

.xiaoxi-pet-menu__divider {
  height: 1px;
  margin: 5px 6px;
  background: var(--color-border-light);
}

.xiaoxi-pet-menu__sub {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  margin: 2px 4px 6px;
  padding: 5px;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.xiaoxi-pet-menu__sub--presets {
  grid-template-columns: 1fr;
}

.xiaoxi-pet-menu__sub--presets .xiaoxi-pet-menu__sub-item {
  flex-wrap: wrap;
  row-gap: 2px;
}

.xiaoxi-pet-menu__sub--presets .xiaoxi-pet-menu__sub-item small {
  flex-basis: 100%;
}

.xiaoxi-pet-menu__group-label {
  margin: 2px 2px 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-2xs);
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.02em;
}

.xiaoxi-pet-menu__outfits {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}

.xiaoxi-pet-menu__outfit {
  flex-wrap: wrap;
  row-gap: 2px;
}

.xiaoxi-pet-menu__outfit small {
  flex-basis: 100%;
}

.xiaoxi-pet-menu__sub-item {
  position: relative;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 4px;
  padding: 6px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.xiaoxi-pet-menu__sub-item small {
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.xiaoxi-pet-menu__sub-item:hover,
.xiaoxi-pet-menu__sub-item:focus-visible,
.xiaoxi-pet-menu__sub-item.is-active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  outline: none;
}

.xiaoxi-pet-menu__sub-item.is-active small {
  color: var(--color-primary);
}

.xiaoxi-pet-menu__sub-item .xiaoxi-pet-menu__check {
  position: absolute;
  top: 2px;
  right: 4px;
  font-size: 10px;
}

/* ------------------------------- 闹钟弹层 ------------------------------- */
.xiaoxi-pet-alarm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 48;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
  background: rgba(11, 31, 27, 0.32);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
}

.xiaoxi-pet-alarm {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(360px, calc(100vw - 24px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  padding: 16px 18px 14px;
  box-sizing: border-box;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-bg-surface);
  box-shadow: var(--shadow-popover);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.xiaoxi-pet-alarm__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.xiaoxi-pet-alarm__eyebrow {
  font-size: var(--text-2xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--color-text-tertiary);
}

.xiaoxi-pet-alarm__head h3 {
  margin: 2px 0 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
}

.xiaoxi-pet-alarm__close {
  flex: none;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.xiaoxi-pet-alarm__close:hover,
.xiaoxi-pet-alarm__close:focus-visible {
  background: var(--color-bg-muted);
  color: var(--color-text-primary);
  outline: none;
}

.xiaoxi-pet-alarm__note {
  margin: 0;
  font-size: var(--text-2xs);
  line-height: 1.6;
  color: var(--color-text-tertiary);
}

.xiaoxi-pet-alarm__current {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  font-size: var(--text-xs);
}

.xiaoxi-pet-alarm__current strong {
  color: var(--color-primary);
  font-weight: 600;
}

.xiaoxi-pet-alarm__current span {
  font-size: var(--text-2xs);
  color: var(--color-text-secondary);
}

.xiaoxi-pet-alarm__group {
  margin: 0;
  padding: 0;
  border: 0;
}

.xiaoxi-pet-alarm__group legend {
  margin-bottom: 6px;
  padding: 0;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-secondary);
}

.xiaoxi-pet-alarm__presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.xiaoxi-pet-alarm__preset {
  padding: 7px 4px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-2xs);
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.xiaoxi-pet-alarm__preset:hover,
.xiaoxi-pet-alarm__preset:focus-visible,
.xiaoxi-pet-alarm__preset.is-active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  outline: none;
}

.xiaoxi-pet-alarm__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-2xs);
  color: var(--color-text-tertiary);
}

.xiaoxi-pet-alarm__field input {
  height: 34px;
  padding: 0 9px;
  box-sizing: border-box;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-xs);
}

.xiaoxi-pet-alarm__field input:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 1px;
}

.xiaoxi-pet-alarm__permission {
  margin: 0;
  font-size: var(--text-2xs);
  line-height: 1.55;
  color: var(--color-text-tertiary);
}

.xiaoxi-pet-alarm__permission[data-permission='denied'],
.xiaoxi-pet-alarm__permission[data-permission='unsupported'] {
  color: var(--color-warning, var(--color-text-tertiary));
}

.xiaoxi-pet-alarm__error {
  margin: 0;
  font-size: var(--text-2xs);
  color: var(--color-danger, #b42318);
}

.xiaoxi-pet-alarm__actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 2px;
}

.xiaoxi-pet-alarm__btn {
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.xiaoxi-pet-alarm__btn:hover,
.xiaoxi-pet-alarm__btn:focus-visible {
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  outline: none;
}

.xiaoxi-pet-alarm__btn--primary {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-bg-surface);
}

.xiaoxi-pet-alarm__btn--primary:hover,
.xiaoxi-pet-alarm__btn--primary:focus-visible {
  background: var(--color-primary-hover, var(--color-primary));
  color: var(--color-bg-surface);
}

/* 过渡 */
.xiaoxi-menu-enter-active,
.xiaoxi-menu-leave-active {
  transition: opacity 120ms ease, transform 120ms ease;
  transform-origin: top left;
}

.xiaoxi-menu-enter-from,
.xiaoxi-menu-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}

.xiaoxi-fade-enter-active,
.xiaoxi-fade-leave-active {
  transition: opacity 140ms ease;
}

.xiaoxi-fade-enter-from,
.xiaoxi-fade-leave-to {
  opacity: 0;
}

@media (max-width: 480px) {
  .xiaoxi-fab:not(.xiaoxi-fab--edge) {
    width: 84px;
    height: 84px;
  }

  .xiaoxi-fab__mascot {
    width: 74px;
    height: 74px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .xiaoxi-fab.xiaoxi-skin--cartoon .xiaoxi-fab__mascot {
    transition: none;
    transform: none !important;
  }

  .xiaoxi-fab,
  .xiaoxi-pet-menu__item,
  .xiaoxi-pet-menu__sub-item,
  .xiaoxi-pet-alarm__preset,
  .xiaoxi-pet-alarm__btn {
    transition: none;
  }

  .xiaoxi-fab--edge,
  .xiaoxi-fab--reacting .xiaoxi-fab__mascot {
    animation: none;
  }

  .xiaoxi-menu-enter-active,
  .xiaoxi-menu-leave-active,
  .xiaoxi-fade-enter-active,
  .xiaoxi-fade-leave-active {
    transition: none;
  }
}
</style>

