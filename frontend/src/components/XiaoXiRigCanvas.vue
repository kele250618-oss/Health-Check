<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { XiaoxiRigRenderer } from '@/pet/live2d/xiaoxiRigRenderer'
import { resolveXiaoXiRigAnchor, resolveXiaoXiRigWalkPose } from '@/pet/live2d/xiaoxiRigLayout'
import { PET_VISUAL_SIZE } from '@/pet/renderer'

const props = withDefaults(defineProps<{ pet: XiaoXiPetApi; drawerOpen?: boolean }>(), {
  drawerOpen: false,
})

const canvasRef = ref<HTMLCanvasElement | null>(null)
const rig = new XiaoxiRigRenderer()

// Original desktop pet walk.png sheet (4 cols × 4 rows, 336×756 per cell)
let walkSheet: HTMLImageElement | null = null

let raf = 0
let loopStarted = false
let disposed = false
let pointerX = 0
let pointerY = 0
let lastBlinkAt = 0
let blinkDurationMs = 150
let nextBlinkDelayMs = 3200

function onPointerMove(e: PointerEvent) {
  pointerX = e.clientX
  pointerY = e.clientY
}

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

/**
 * Exact ground-contact foot shear rendering algorithm copied from
 * langcore-live2d-studio/src/PetApp.tsx (lines 218-234).
 */
function drawWalkSheetFrame(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  x: number,
  y: number,
  visualSize: number,
  dir: number, // 1 = right (row 2), -1 = left (row 3)
  col: number,
  phase: number,
) {
  const row = dir >= 0 ? 2 : 3
  const cellW = 336
  const cellH = 756
  const outW = 432
  const offsetX = 48
  const shift = (row === 2 ? 1 : -1) * (0.5 - phase) * 76
  const sx = (col % 4) * cellW
  const sy = row * cellH
  const scale = visualSize / cellH

  ctx.save()
  ctx.translate(x, y)

  // Soft grounded shadow
  ctx.save()
  ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
  ctx.beginPath()
  ctx.ellipse(0, -2, visualSize * 0.22, visualSize * 0.032, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.scale(scale, scale)
  ctx.translate(-outW / 2, -cellH)

  // Upper body (no shear)
  ctx.drawImage(sheet, sx, sy, cellW, 492, offsetX, 0, cellW, 492)
  // Lower body with smoothstep ground-contact shift
  for (let syRow = 492; syRow < cellH; syRow += 2) {
    const u = Math.min(1, (syRow - 492) / 158)
    const smooth = u * u * (3 - 2 * u)
    ctx.drawImage(sheet, sx, sy + syRow, cellW, 2, offsetX + shift * smooth, syRow, cellW, 2)
  }

  ctx.restore()
}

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

  // 抽屉打开 / 隐藏 / 收为侧边箭头时只保留 FAB 行为，画布彻底清空，避免残留精灵压住页面或位置错乱。
  if (props.drawerOpen || props.pet.edgeTab.value || props.pet.hidden.value) return

  const scale = Number(props.pet.scale.value) || 1
  const visualSize = PET_VISUAL_SIZE * scale
  const boxSize = props.pet.size.value
  const visual = props.pet.visualPosition.value
  const isDragging = Boolean(props.pet.dragging?.value)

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

  const isResting = props.pet.activityMode?.value === 'rest'
  // 步态只认 WalkController：巡逻暂停（悬停/拖拽/菜单/抽屉/停步）时状态不是 walk，精灵必须原地站立。
  const walking = !isResting && !isDragging && props.pet.patrolState?.value === 'walk'
  const facing = props.pet.direction?.value < 0 ? -1 : 1

  if (walking && walkSheet) {
    const pose = resolveXiaoXiRigWalkPose(
      props.pet.walkFrameIndex?.value,
      props.pet.patrolWalkFrameElapsedMs?.value,
      props.pet.patrolWalkFrameMs?.value,
    )
    drawWalkSheetFrame(ctx, walkSheet, x, y, visualSize, facing, pose.col, pose.phase)
    return
  }

  if (!rig.isReady) return

  // Natural blinking schedule (stays gently closed in rest mode)
  let blink = 0
  if (isResting) {
    blink = 1
  } else {
    if (lastBlinkAt === 0) lastBlinkAt = nowMs
    const sinceBlink = nowMs - lastBlinkAt
    if (sinceBlink >= nextBlinkDelayMs) {
      const bp = sinceBlink - nextBlinkDelayMs
      if (bp < blinkDurationMs) {
        blink =
          bp < blinkDurationMs * 0.5
            ? bp / (blinkDurationMs * 0.5)
            : 1 - (bp - blinkDurationMs * 0.5) / (blinkDurationMs * 0.5)
      } else {
        lastBlinkAt = nowMs
        nextBlinkDelayMs = 2600 + Math.random() * 2800
      }
    }
  }

  const headY = y - visualSize * 0.55
  const gxRaw = (pointerX - x) / 260
  const gyRaw = (pointerY - headY) / 260
  const gazeX = isResting ? 0 : Math.max(-1, Math.min(1, gxRaw)) * (facing < 0 ? -1 : 1)
  const gazeY = isResting ? 0 : Math.max(-1, Math.min(1, gyRaw))

  rig.draw(ctx, {
    x,
    y,
    size: visualSize,
    facing,
    timeMs: nowMs,
    walking: false,
    blink,
    gazeX,
    gazeY,
    opacity: 1,
  })
}

function ensureRenderLoop(): void {
  if (disposed || loopStarted) return
  loopStarted = true
  raf = requestAnimationFrame(drawFrame)
}

onMounted(async () => {
  pointerX = window.innerWidth / 2
  pointerY = window.innerHeight / 2
  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('pointermove', onPointerMove, { passive: true })

  const img = new Image()
  img.crossOrigin = 'anonymous'
  const onSheetReady = () => {
    if (disposed) return
    walkSheet = img
    ensureRenderLoop()
  }
  img.onload = onSheetReady
  img.src = '/characters/xiaoxi/walk.png'
  if (typeof img.decode === 'function') {
    img
      .decode()
      .then(onSheetReady)
      .catch(() => {})
  }

  const ok = await rig.load('/characters/xiaoxi')
  if (!disposed && (ok || walkSheet)) ensureRenderLoop()
})

onBeforeUnmount(() => {
  disposed = true
  loopStarted = false
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', resize)
  window.removeEventListener('pointermove', onPointerMove)
  rig.destroy()
  walkSheet = null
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
