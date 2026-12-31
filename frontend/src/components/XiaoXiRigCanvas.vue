<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { XiaoXiPetApi } from '@/composables/useXiaoXiPet'
import { XiaoxiRigRenderer } from '@/pet/live2d/xiaoxiRigRenderer'
import { PET_VISUAL_SIZE } from '@/pet/renderer'

const props = defineProps<{ pet: XiaoXiPetApi }>()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const rig = new XiaoxiRigRenderer()

// Original desktop pet walk.png sheet (4 cols × 4 rows, 336×756 per cell)
let walkSheet: HTMLImageElement | null = null
let walkFrameStartMs = 0
let walkFrameCol = 0
const WALK_FRAME_DURATION_MS = 150

let raf = 0
let disposed = false
let pointerX = 0
let pointerY = 0
let lastX = 0
let hasLastX = false
let facing = 1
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

  // Desktop pet model handles default ('sport') outfit in idle, walk, AND rest modes.
  // Other wardrobe outfits fall through seamlessly to PetCanvasRenderer underneath.
  if (props.pet.edgeTab.value) { walkFrameStartMs = 0; return }

  const scale = Number(props.pet.scale.value) || 1
  const visualSize = PET_VISUAL_SIZE * scale
  const boxSize = props.pet.size.value
  const visual = props.pet.visualPosition.value
  const isDragging = Boolean(props.pet.dragging?.value)
  const isPatrolling = Boolean(props.pet.patrolMode?.value)
  const patrolX = props.pet.canvasMotion?.patrolX
  const livePatrol = !isDragging && isPatrolling && typeof patrolX === 'number' && Number.isFinite(patrolX)
  // 与既有 96px 透明 FAB 命中框共用同一个左上缘坐标：渲染精灵（128px）以 FAB 框中心为水平中心、底边对齐脚底。
  // 巡逻时 canvasMotion.patrolX 是逐帧写入的实时左缘（base.x 只在停步/commit 时更新），不能直接当中心使用。
  const left = livePatrol ? patrolX : visual.x
  const x = left + boxSize.width / 2
  const ground = window.innerHeight - (isPatrolling ? 8 : 12)
  const y = Math.max(0, Math.min(ground, visual.y + boxSize.height))

  const dx = hasLastX ? x - lastX : 0
  lastX = x
  hasLastX = true

  const isResting = props.pet.activityMode?.value === 'rest'
  const petWalking = Boolean(props.pet.walking?.value)
  const moving = !isResting && isPatrolling && !isDragging && Math.abs(dx) > 0.2
  const walking = !isResting && !isDragging && (petWalking || moving)

  if (!isDragging && isPatrolling && Math.abs(dx) > 0.35) {
    facing = dx < 0 ? -1 : 1
  } else if (props.pet.direction?.value < 0) {
    facing = -1
  } else {
    facing = 1
  }

  if (walking && walkSheet) {
    if (walkFrameStartMs === 0) walkFrameStartMs = nowMs
    const elapsed = nowMs - walkFrameStartMs
    if (elapsed >= WALK_FRAME_DURATION_MS) {
      walkFrameCol = (walkFrameCol + 1) % 4
      walkFrameStartMs = nowMs
    }
    const phase = Math.min(1, (nowMs - walkFrameStartMs) / WALK_FRAME_DURATION_MS)
    drawWalkSheetFrame(ctx, walkSheet, x, y, visualSize, facing, walkFrameCol, phase)
    return
  }

  walkFrameStartMs = 0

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

onMounted(async () => {
  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('pointermove', onPointerMove, { passive: true })

  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    if (!disposed) walkSheet = img
  }
  img.src = '/characters/xiaoxi/walk.png'
  if (typeof img.decode === 'function') {
    img
      .decode()
      .then(() => {
        if (!disposed) walkSheet = img
      })
      .catch(() => {})
  }

  const ok = await rig.load('/characters/xiaoxi')
  if ((ok || walkSheet) && !disposed) {
    raf = requestAnimationFrame(drawFrame)
  }
})

onBeforeUnmount(() => {
  disposed = true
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
