<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { resolveXiaoXiRigAnchor } from '@/pet/live2d/xiaoxiRigLayout'
import { PET_VISUAL_SIZE } from '@/pet/renderer'
import {
  XIAO_XI_OUTFIT_BASELINE_Y,
  loadXiaoXiOutfits,
  resolveXiaoXiOutfitAnchor,
  resolveXiaoXiOutfitDisplayFrame,
  resolveXiaoXiOutfitFramePosWithFallback,
  resolveXiaoXiOutfitLiftSway,
  resolveXiaoXiOutfitPackId,
  type LoadedXiaoXiOutfits,
  type LoadedXiaoXiOutfit,
} from '@/config/xiaoxiOutfits'
import { clampPetDeltaMs } from '@/pet/PetAnimationFSM'
import {
  XIAO_XI_SLEEP_SHEET,
  XiaoXiSleepAnimator,
  loadXiaoXiSleepSheet,
  resolveXiaoXiSleepDrawRect,
  resolveXiaoXiSleepFrameCell,
  resolveXiaoXiSleepRequested,
  type LoadedXiaoXiSleepSheet,
} from '@/config/xiaoxiSleep'
import {
  XIAO_XI_SPORT_RELAX_SHEET,
  XiaoXiSportRelaxAnimator,
  loadXiaoXiSportRelaxSheet,
  resolveXiaoXiSportRelaxDrawRect,
  resolveXiaoXiSportRelaxFrameCell,
  resolveXiaoXiSportRelaxRequested,
  type LoadedXiaoXiSportRelaxSheet,
} from '@/config/xiaoxiSportRelax'
import { actionFrame as sampleFrame, actionLabels, loadAction, type Action } from '@/pet/actions'
import { XIAO_XI_ACTION_LIBRARY } from '@/config/xiaoxiActionFlow'
import {
  drawXiaoXiActionFrame,
  loadXiaoXiActionImages,
  type LoadedXiaoXiActionImages,
} from '@/pet/xiaoxiActionRenderer'

const props = withDefaults(defineProps<{ pet: XiaoXiPetApi; drawerOpen?: boolean }>(), {
  drawerOpen: false,
})

const canvasRef = ref<HTMLCanvasElement | null>(null)

// 4 套穿搭新精灵图（/assets/outfits，200×200 格、脚底基线 y=189、8×4 格）。
// 唯一视觉来源：待机 / 行走 / 掉头 / 拖拽 / 休息 / 睡眠全部取当前穿搭帧，
// 不再回退旧 rig（/characters/xiaoxi/parts）与旧 walk.png，避免换装后拖拽或功能交互串出其他服装。
let outfitPack: LoadedXiaoXiOutfits | null = null
// 行动流库精灵图（/characters/xiaoxi/actions：neutral_wave_4f / happy_4f / angry_pout_4f / sad_4f，336×756×4 横向切片）。
let actionImages: LoadedXiaoXiActionImages | null = null
// 休息/睡觉模式 8 帧雪碧图与两段式状态机（纯时间驱动，rAF 内用钳制 dt 推进，不创建独立定时器）。
let sleepSheet: LoadedXiaoXiSleepSheet | null = null
const sleepAnimator = new XiaoXiSleepAnimator()

let sportRelaxSheet: LoadedXiaoXiSportRelaxSheet | null = null
const sportRelaxAnimator = new XiaoXiSportRelaxAnimator()
const sheets = new Map<Action, HTMLImageElement>()
let previousAction: Action | undefined
let elapsed = 0

let raf = 0
let loopStarted = false
let disposed = false

function resize() {
  const el = canvasRef.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth || 1
  const h = window.innerHeight || 1
  if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
    el.width = Math.round(w * dpr)
    el.height = Math.round(h * dpr)
    el.style.width = `${w}px`
    el.style.height = `${h}px`
  }
}

interface OutfitSpriteRenderOptions {
  /** 拎起悬空：按 manifest 顶部抓取锚点绘制（与地面底部锚点不混用），不画贴地阴影。 */
  lifted?: boolean
  /** 命中框高度（px）：用于把顶部抓取点换算到与地面帧一致的单元格顶部位置，抓起瞬间不跳位。 */
  boxHeight?: number
  /** 悬停闭眼帧的轻缓左右晃动（px / 弧度）。 */
  swayOffsetX?: number
  swayRotation?: number
}

/**
 * 绘制 4 套穿搭精灵帧：
 * - 地面状态（待机/行走/掉头/休息/睡眠）：底部中心锚点（基线 y=189/200），画布脚底与命中框底边重合，
 *   scaleY 仅用于静态待机帧绕脚底原点的轻微呼吸；
 * - 拎起状态（lifted）：顶部抓取锚点（manifest anchors.lifted = {0.5, 0.14}），绕抓取点绘制并叠加悬停轻晃。
 */
function drawOutfitSprite(
  ctx: CanvasRenderingContext2D,
  outfit: LoadedXiaoXiOutfit,
  frameKey: string,
  x: number,
  y: number,
  visualSize: number,
  scaleY = 1,
  render: OutfitSpriteRenderOptions = {},
): boolean {
  const pos = resolveXiaoXiOutfitFramePosWithFallback(outfit.manifest, frameKey)
  if (!pos) return false
  const { cellWidth, cellHeight, baselineY } = outfit.manifest
  const drawSize = visualSize
  const baselineRatio = (baselineY > 0 ? baselineY : XIAO_XI_OUTFIT_BASELINE_Y) / cellHeight

  if (render.lifted) {
    const liftedAnchor = resolveXiaoXiOutfitAnchor(outfit.manifest, 'lifted')
    const boxHeight = typeof render.boxHeight === 'number' && Number.isFinite(render.boxHeight)
      ? render.boxHeight
      : drawSize * 0.75
    // 地面帧单元格顶部 = y - drawSize * baselineRatio；拎起时把顶部抓取锚点对齐到同一位置（随后随命中框移动），
    // 因此抓起瞬间不产生竖向跳位，拖拽/下落时整只角色跟随命中框。
    const cellTopY = y - drawSize * baselineRatio
    const grabX = x + (render.swayOffsetX ?? 0)
    const grabY = cellTopY + drawSize * liftedAnchor.y
    ctx.save()
    ctx.translate(grabX, grabY)
    if (render.swayRotation) ctx.rotate(render.swayRotation)
    ctx.drawImage(
      outfit.image,
      pos.col * cellWidth,
      pos.row * cellHeight,
      cellWidth,
      cellHeight,
      -drawSize * liftedAnchor.x,
      -drawSize * liftedAnchor.y,
      drawSize,
      drawSize,
    )
    ctx.restore()
    return true
  }

  // 贴地柔和阴影：精灵帧不带阴影，与脚底锚点同心，避免角色悬浮感。
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.translate(x, y)
  if (scaleY !== 1) ctx.scale(1, scaleY)
  ctx.drawImage(
    outfit.image,
    pos.col * cellWidth,
    pos.row * cellHeight,
    cellWidth,
    cellHeight,
    -drawSize / 2,
    -drawSize * baselineRatio,
    drawSize,
    drawSize,
  )
  ctx.restore()
  return true
}

/**
 * 绘制休息/睡觉模式 8 帧雪碧图帧：
 * - 底部中心锚点与脚底基线 y=370/378 对齐 `footY`（与穿搭精灵图同一站位）；
 * - 坐标/尺寸取整，帧间共用同一矩形，切帧无缩放抖动、无白边（透明底由预处理脚本保证）；
 * - 阴影与穿搭地面帧一致，躺姿时角色不会悬浮。
 */
function drawSleepFrame(
  ctx: CanvasRenderingContext2D,
  sheet: LoadedXiaoXiSleepSheet,
  frameIndex: number,
  x: number,
  y: number,
  visualSize: number,
): void {
  const cell = resolveXiaoXiSleepFrameCell(frameIndex)
  const rect = resolveXiaoXiSleepDrawRect(x, y, visualSize)

  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.drawImage(
    sheet.image,
    cell.sx,
    cell.sy,
    XIAO_XI_SLEEP_SHEET.cellWidth,
    XIAO_XI_SLEEP_SHEET.cellHeight,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  )
}

function drawSportRelaxFrame(
  ctx: CanvasRenderingContext2D,
  sheet: LoadedXiaoXiSportRelaxSheet,
  frameIndex: number,
  x: number,
  y: number,
  visualSize: number,
): void {
  const cell = resolveXiaoXiSportRelaxFrameCell(frameIndex)
  const rect = resolveXiaoXiSportRelaxDrawRect(x, y, visualSize)

  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(x, y - 2, visualSize * 0.21, visualSize * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.drawImage(
    sheet.image,
    cell.sx,
    cell.sy,
    XIAO_XI_SPORT_RELAX_SHEET.cellWidth,
    XIAO_XI_SPORT_RELAX_SHEET.cellHeight,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  )
}

/** 悬停轻晃相位时钟（按钳制后的 dt 累加，掉帧/后台切回不跳相位）。 */
let lastFrameTs = 0
let swayClockMs = 0
let lastLiftFrameKey = ''

function drawFrame(nowMs: number) {
  if (disposed) return
  raf = requestAnimationFrame(drawFrame)

  const el = canvasRef.value
  if (!el) return
  const ctx = el.getContext('2d')
  if (!ctx) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)

  // 统一 dt 上限 clamp（≤50ms）：后台标签页切回/掉帧时相位与轻晃不会一步跳变。
  const dtMs = lastFrameTs ? clampPetDeltaMs(nowMs - lastFrameTs) : 0
  lastFrameTs = nowMs

  // 抽屉打开 / 隐藏 / 收为侧边箭头时只保留 FAB 行为，画布彻底清空，避免残留精灵压住页面或位置错乱。
  if (props.drawerOpen || props.pet.edgeTab.value || props.pet.hidden.value) return

  const scale = Number(props.pet.scale.value) || 1
  const visualSize = PET_VISUAL_SIZE * scale
  const boxSize = props.pet.size.value
  const visual = props.pet.visualPosition.value
  const isDragging = Boolean(props.pet.dragging?.value)
  const lifted = Boolean(props.pet.lifted?.value)
  const liftFalling = Boolean(props.pet.liftFalling?.value)

  // 唯一位置事实源：巡逻实时左缘取 Walker 写入的 canvasMotion.patrolX，其余取 visualPosition；
  // 水平中心 = 命中框中心，脚底 = 命中框底边。绝不在此处自行推进坐标或回写 patrolX。
  const anchor = resolveXiaoXiRigAnchor({
    visualX: visual.x,
    visualY: visual.y,
    boxWidth: boxSize.width,
    boxHeight: boxSize.height,
    patrolX: props.pet.canvasMotion?.patrolX,
    patrolMode: Boolean(props.pet.patrolMode?.value),
    dragging: isDragging,
    edgeTab: Boolean(props.pet.edgeTab.value),
    hidden: Boolean(props.pet.hidden.value),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  })
  if (!anchor.visible) return
  const x = anchor.centerX
  const y = anchor.footY

  // 行动流库：状态机时钟由可见渲染层驱动（内部钳制单帧 dt ≤50ms，切后台回来不跳帧）。
  // 播放期间优先绘制行动流精灵图（单格 336×756 严格切片 + 底部中心锚点），
  // 播完自动回落 idle，同一帧无缝切回当前穿搭待机帧；拎起/拖拽期间让位给拖拽动画。
  const actionFrame = props.pet.tickActionFlow ? props.pet.tickActionFlow(dtMs) : null
  if (actionFrame && actionFrame.actionId && !lifted && !isDragging) {
    const action = XIAO_XI_ACTION_LIBRARY[actionFrame.actionId]
    const actionImage = actionImages?.images[actionFrame.actionId]
    if (action && actionImage) {
      drawXiaoXiActionFrame(ctx, {
        image: actionImage,
        action,
        frameIndex: actionFrame.frameIndex,
        anchor: { x, y },
        visualSize,
        canvasPixelWidth: el.width,
        canvasPixelHeight: el.height,
        dpr,
        reducedMotion: Boolean(props.pet.reducedMotion?.value),
      })
      return
    }
  }

  const isResting = props.pet.activityMode?.value === 'rest'
  const isSleeping = props.pet.state?.value === 'sleep'
  const sleepRequested = resolveXiaoXiSleepRequested({
    activityMode: props.pet.activityMode?.value,
    petState: props.pet.state?.value,
    framePreset: props.pet.framePreset?.value,
  })
  // 步态只认 WalkController：巡逻暂停（悬停/拖拽/拎起/菜单/抽屉/停步/休息/睡眠）时状态不是 walk，精灵必须原地站立。
  const walking = !sleepRequested && !isDragging && !lifted && props.pet.patrolState?.value === 'walk'
  const turning = Boolean(props.pet.turnPause?.value) || props.pet.patrolState?.value === 'turn'
  const facing = props.pet.direction?.value < 0 ? -1 : 1

  // 休息/睡觉模式：8 帧睡觉雪碧图两段式动画（0→1→2→3→4 入睡过渡 → 5→6→7 熟睡呼吸循环；
  // 退出时 4→3→2→1→0 唤醒回退）。状态机完全由本渲染循环的钳制 dt 推进，幂等切换不叠加动画；
  // 拎起/拖拽/行走/转身期间硬重置并让位给对应动作帧，避免睡眠帧盖住其他动作状态；
  // 睡觉贴图未加载时回退既有穿搭待机帧。
  if (isDragging || lifted || walking || turning) {
    sleepAnimator.reset()
  } else if (sleepRequested) {
    sleepAnimator.activate()
    const sleepFrame = sleepAnimator.advance(dtMs)
    if (sleepFrame !== null && sleepSheet) {
      drawSleepFrame(ctx, sleepSheet, sleepFrame, x, y, visualSize)
      return
    }
  } else {
    sleepAnimator.deactivate()
    const wakeFrame = sleepAnimator.advance(dtMs)
    if (wakeFrame !== null && sleepSheet) {
      drawSleepFrame(ctx, sleepSheet, wakeFrame, x, y, visualSize)
      return
    }
  }

  const sportRelaxRequested = resolveXiaoXiSportRelaxRequested({
    activityMode: props.pet.activityMode?.value,
    sleeping: sleepRequested,
  })
  if (isDragging || lifted || walking || turning || !sportRelaxRequested) {
    sportRelaxAnimator.reset()
  } else {
    sportRelaxAnimator.activate()
    const frame = sportRelaxAnimator.advance(dtMs)
    if (frame !== null && sportRelaxSheet) {
      drawSportRelaxFrame(ctx, sportRelaxSheet, frame, x, y, visualSize)
      return
    }
  }

  // 原有巡逻（含驻留、转身）、手动休闲及睡眠始终由各自的动画器接管。
  let selected = props.pet.action?.value
  let image = sheets.get(selected)
  const preset = props.pet.framePreset.value !== 'auto'
  if (image && (preset || (!props.pet.patrolMode.value && !walking && !turning)) && !isDragging &&
      !lifted && !liftFalling && !sleepRequested && !sportRelaxRequested) {
    elapsed = previousAction === selected ? elapsed + dtMs : 0
    previousAction = selected
    let index = sampleFrame(selected, elapsed)
    if (index === null) {
      props.pet.finishOneShot(selected)
      selected = props.pet.action.value
      elapsed = 0
      previousAction = selected
      index = 0
      image = props.pet.patrolMode.value ? undefined : sheets.get(selected)
    }
    if (image) {
      drawSleepFrame(ctx, { image, url: image.src }, props.pet.reducedMotion.value ? 0 : index, x, y, visualSize)
      return
    }
  }
  previousAction = undefined

  // 4 套穿搭精灵图是唯一视觉来源：待机 / 行走 / 掉头 / 拎起 / 休息 / 睡眠全部取当前穿搭帧。
  // 换装只切换绘制的 outfit 贴图，不触碰巡逻状态 / 位置 / 朝向 / 拎起帧进度，实现无感换装。
  const packId = resolveXiaoXiOutfitPackId(props.pet.outfit?.value)
  const outfit = outfitPack?.outfits[packId] ?? null
  if (!outfit) return

  const display = resolveXiaoXiOutfitDisplayFrame({
    turning,
    walkFrameKey: props.pet.walkFrameKey?.value ?? '',
    walking,
    direction: facing,
    // 行走帧相位只认真实位移：12.5px/帧（100px/s ÷ 8fps），减速/起步自动随步速变慢，不滑步不闪帧。
    walkDistancePx: props.pet.patrolDistanceAccumulated?.value,
    walkElapsedMs: props.pet.walkElapsedMs?.value,
    walkFps: outfit.manifest.animations?.walk_r?.fps ?? outfit.manifest.fps?.walk,
    // 拎起悬空优先于行走/掉头/拖拽兜底：帧索引只由指针层 liftFrameKey 决定，与位移/朝向解耦。
    lifted,
    liftFrameKey: props.pet.liftFrameKey?.value,
    liftedFalling: liftFalling,
    dragging: isDragging,
    resting: isResting,
    sleeping: isSleeping,
    nowMs,
    idleFps: outfit.manifest.fps?.idle ?? (outfit.staticIdle ? 3 : 3.5),
    idleFrames: outfit.manifest.animations?.idle?.frames?.length ?? 4,
    staticIdle: outfit.staticIdle,
  })

  if (display.frameKey !== lastLiftFrameKey) {
    if (display.frameKey === 'lifted_4') swayClockMs = 0
    lastLiftFrameKey = display.frameKey
  }
  const sway = display.lifted && display.sway && !liftFalling
    ? resolveXiaoXiOutfitLiftSway(swayClockMs, Boolean(props.pet.reducedMotion?.value))
    : { offsetXRatio: 0, rotation: 0 }
  if (display.lifted) swayClockMs += dtMs
  else swayClockMs = 0

  drawOutfitSprite(ctx, outfit, display.frameKey, x, y, visualSize, display.scaleY, {
    lifted: display.lifted,
    boxHeight: boxSize.height,
    swayOffsetX: sway.offsetXRatio * visualSize,
    swayRotation: sway.rotation,
  })
}

function ensureRenderLoop(): void {
  if (disposed || loopStarted) return
  loopStarted = true
  raf = requestAnimationFrame(drawFrame)
}

onMounted(() => {
  sportRelaxAnimator.reset()
  void loadXiaoXiSportRelaxSheet().then(loaded => {
    if (disposed || !loaded) return
    sportRelaxSheet = loaded
    ensureRenderLoop()
  })
  if (import.meta.env.MODE !== 'test') {
    for (const action of Object.keys(actionLabels) as Action[]) {
      if (action === 'walk') continue
      void loadAction(action).then(image => {
        if (disposed) return
        sheets.set(action, image)
        ensureRenderLoop()
      }).catch(() => console.warn('小析动作图加载失败', action))
    }
  }
  resize()
  window.addEventListener('resize', resize)

  // 异步预取 4 套穿搭清单与精灵图（唯一视觉来源；未就绪时画布保持清空，不回退其他服装；MODE=test 时跳过）。
  void loadXiaoXiOutfits().then((pack) => {
    if (disposed || !pack) return
    outfitPack = pack
    ensureRenderLoop()
  })
  // 行动流库精灵图独立预取：未就绪时行动流请求继续计时，视觉回退既有穿搭帧，不阻塞、不破图。
  void loadXiaoXiActionImages().then((loaded) => {
    if (disposed || !loaded) return
    actionImages = loaded
  })
  // 休息/睡觉模式 8 帧雪碧图独立预取：未就绪时休息/睡眠回退穿搭待机帧，不阻塞其他动作状态。
  sleepAnimator.reset()
  void loadXiaoXiSleepSheet().then((loaded) => {
    if (disposed || !loaded) return
    sleepSheet = loaded
    ensureRenderLoop()
  })
})

onBeforeUnmount(() => {
  disposed = true
  loopStarted = false
  lastFrameTs = 0
  swayClockMs = 0
  lastLiftFrameKey = ''
  sleepAnimator.reset()
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', resize)
  outfitPack = null
  actionImages = null
  sportRelaxAnimator.reset()
  sportRelaxSheet = null
  sheets.clear()
  sleepSheet = null
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="xiaoxi-rig-canvas"
    data-testid="xiaoxi-rig-canvas"
    aria-hidden="true"
  />
</template>

<style scoped>
.xiaoxi-rig-canvas {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 41;
}
</style>
