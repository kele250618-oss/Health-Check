/**
 * 小析 Canvas 眨眼配置（200×200 单元格坐标）。
 *
 * 图集本身没有独立闭眼帧；为保持 32 帧资源不变，渲染器在眨眼瞬间按动作的眼部包围盒
 * 叠加肤色眼睑与深色睫线。仅收录睁眼且处于常用循环/分析/问候链上的动作，
 * 已闭眼或夸张表情帧（睡眠、开心眯眼、星星眼等）不叠加，避免双重眼睑。
 */
export interface PetBlinkEyes {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type PetBlinkEyePair = readonly [PetBlinkEyes, PetBlinkEyes]

/** 一次眨眼总时长（ms）：快速闭合 + 稍慢睁开。 */
export const PET_BLINK_DURATION_MS = 170

/** 自动眨眼：首次延迟与随后间隔范围（ms）。 */
export const PET_BLINK_FIRST_DELAY_MS = 1800
export const PET_BLINK_INTERVAL_MIN_MS = 2800
export const PET_BLINK_INTERVAL_MAX_MS = 5200
/** 连续第二次眨眼的间隔（ms）。 */
export const PET_BLINK_DOUBLE_GAP_MS = 110

/** 200×200 单元格内的双眼眼睑覆盖范围（左上角 x/y + 宽高，按图集原始像素计）。 */
export const PET_BLINK_EYE_BOXES: Record<string, PetBlinkEyePair> = {
  idle: [
    { x: 77, y: 74, width: 14, height: 18 },
    { x: 108, y: 75, width: 15, height: 17 },
  ],
  walk_1: [
    { x: 69, y: 75, width: 12, height: 16 },
    { x: 99, y: 75, width: 13, height: 15 },
  ],
  walk_2: [
    { x: 70, y: 75, width: 12, height: 16 },
    { x: 99, y: 74, width: 14, height: 17 },
  ],
  walk_3: [
    { x: 86, y: 75, width: 15, height: 17 },
    { x: 117, y: 75, width: 13, height: 15 },
  ],
  walk_4: [
    { x: 86, y: 74, width: 15, height: 17 },
    { x: 118, y: 75, width: 12, height: 16 },
  ],
  run_1: [
    { x: 65, y: 76, width: 14, height: 16 },
    { x: 95, y: 75, width: 15, height: 15 },
  ],
  run_2: [
    { x: 65, y: 76, width: 13, height: 14 },
    { x: 95, y: 75, width: 15, height: 17 },
  ],
  run_3: [
    { x: 65, y: 76, width: 13, height: 13 },
    { x: 94, y: 76, width: 15, height: 16 },
  ],
  think_q: [
    { x: 71, y: 77, width: 15, height: 17 },
    { x: 102, y: 74, width: 15, height: 15 },
  ],
  note_taking: [
    { x: 82, y: 78, width: 15, height: 14 },
    { x: 113, y: 79, width: 12, height: 13 },
  ],
  report_board: [
    { x: 69, y: 76, width: 12, height: 14 },
    { x: 98, y: 76, width: 15, height: 13 },
  ],
  greet: [
    { x: 78, y: 76, width: 15, height: 17 },
    { x: 110, y: 76, width: 13, height: 14 },
  ],
  ok_sparkle: [
    { x: 76, y: 76, width: 13, height: 14 },
    { x: 106, y: 76, width: 15, height: 17 },
  ],
}

/** 0（睁开）→ 1（闭合）→ 0（睁开）：约 34% 时间闭合、66% 时间睁开，闭合快于睁开。 */
export function blinkClosureAt(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  if (elapsedMs >= PET_BLINK_DURATION_MS) return 0
  const p = elapsedMs / PET_BLINK_DURATION_MS
  return p < 0.34 ? p / 0.34 : Math.max(0, 1 - (p - 0.34) / 0.66)
}
