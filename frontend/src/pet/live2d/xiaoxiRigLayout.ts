/**
 * 小析桌宠画布锚点布局：把真实巡逻/拖拽状态映射为画布锚点。
 * 不写回任何状态，禁止在渲染层偷偷推进/覆写 canvasMotion.patrolX。
 * 旧 Rig 的 walk.png 步态相位 helper 已随独立 Electron 桌宠业务一并移除。
 */
export interface XiaoXiRigAnchorInput {
  visualX: number
  visualY: number
  boxWidth: number
  boxHeight: number
  patrolX?: number
  patrolMode: boolean
  dragging: boolean
  edgeTab: boolean
  hidden: boolean
  viewportWidth: number
  viewportHeight: number
}

export interface XiaoXiRigAnchor {
  visible: boolean
  /** 与 96px 透明 FAB 命中框一致的左上缘 X（巡逻时为实时 canvasMotion.patrolX）。 */
  left: number
  /** 精灵水平中心 X（脚底/身体中轴）。 */
  centerX: number
  /** 精灵脚底 Y（底边对齐 FAB 底边，并钳制在安全地面线以上）。 */
  footY: number
  livePatrol: boolean
}

export function resolveXiaoXiRigAnchor(input: XiaoXiRigAnchorInput): XiaoXiRigAnchor {
  const rawFootY = input.visualY + input.boxHeight
  const fallback: XiaoXiRigAnchor = {
    visible: false,
    left: input.visualX,
    centerX: input.visualX + input.boxWidth / 2,
    footY: rawFootY,
    livePatrol: false,
  }
  if (input.edgeTab || input.hidden) return fallback

  const livePatrol = input.patrolMode
    && !input.dragging
    && typeof input.patrolX === 'number'
    && Number.isFinite(input.patrolX)
  const left = livePatrol ? input.patrolX as number : input.visualX
  // 巡逻模式贴底部 8px 安全地面线，自由/拖拽态贴 12px，与 PetCanvasRenderer.anchor 保持一致。
  const ground = input.viewportHeight - (input.patrolMode ? 8 : 12)
  const footY = Math.max(0, Math.min(ground, rawFootY))
  return {
    visible: true,
    left,
    centerX: left + input.boxWidth / 2,
    footY,
    livePatrol,
  }
}
