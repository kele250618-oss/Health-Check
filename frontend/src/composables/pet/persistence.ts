/**
 * 小析桌宠 / 智能助手持久化读写边界（localStorage keys 统一经由本模块）。
 *
 * 这里不新增/修改任何 storage key：仅把既有 `@/utils/assistant`、`@/utils/assistantWardrobe`、
 * `@/config/xiaoxiFrames*`、`@/config/xiaoxiWardrobe` 中定义的读写函数收口到一处：
 * - 位置 / 最近安全横坐标：`assistant`（ASSISTANT_POSITION_STORAGE_KEY、last-x key）
 * - 缩放 / 闹钟：`assistantWardrobe`（scale / alarm keys）
 * - 手动活动模式（运动休闲 / 休息）：`xiaoxiFrames`（activity-mode key）
 * - 穿搭选择 / 手动标记：`xiaoxiWardrobe`（outfit / manual keys）
 * - 帧预设：`xiaoxiFrames64`（frame-preset key）
 * - 巡逻 / 隐藏偏好由 `useMascotPet` 自行持久化，不在此处重复读写。
 *
 * 运行期行为与拆分前完全一致（同函数、同 key、同默认值）；拆分后 `useXiaoXiPet.ts` 只依赖本模块。
 */
import { clampAssistantPosition, loadAssistantPosition, saveAssistantPosition, type AssistantPosition, type AssistantSize, type AssistantViewport } from '@/utils/assistant'
import {
  ASSISTANT_PET_DEFAULT_Y_RATIO,
  loadAssistantPetAlarm,
  loadAssistantPetLastX,
  loadAssistantPetScale,
  saveAssistantPetAlarm,
  saveAssistantPetLastX,
  saveAssistantPetScale,
} from '@/utils/assistantWardrobe'
import { loadXiaoXiPetActivityMode, saveXiaoXiPetActivityMode } from '@/config/xiaoxiFrames'
import { loadXiaoXiFramePreset, saveXiaoXiFramePreset } from '@/config/xiaoxiFrames64'
import {
  loadXiaoXiWardrobeManual,
  loadXiaoXiWardrobeOutfit,
  saveXiaoXiWardrobeManual,
  saveXiaoXiWardrobeOutfit,
} from '@/config/xiaoxiWardrobe'

export {
  loadAssistantPetAlarm,
  loadAssistantPetLastX,
  loadAssistantPetScale,
  loadAssistantPosition,
  loadXiaoXiFramePreset,
  loadXiaoXiPetActivityMode,
  loadXiaoXiWardrobeManual,
  loadXiaoXiWardrobeOutfit,
  saveAssistantPetAlarm,
  saveAssistantPetLastX,
  saveAssistantPetScale,
  saveAssistantPosition,
  saveXiaoXiFramePreset,
  saveXiaoXiPetActivityMode,
  saveXiaoXiWardrobeManual,
  saveXiaoXiWardrobeOutfit,
}

/** 最近安全横坐标（last-x）节流写入间隔（ms）；与拆分前一致。 */
export const LAST_X_SAVE_DEBOUNCE_MS = 350

/**
 * 初始站位解析（与拆分前 useXiaoXiPet 初始化逻辑逐行一致）：
 * 1. 优先恢复上次保存的完整位置；
 * 2. 否则若存在 last-x 记忆，则 x 用 last-x、y 用页面中段的自由站位；
 * 3. 否则页面右侧中段自由站位；最终按当前尺寸/视口钳制。
 * 不再默认贴底或进入底部停靠栏：首次打开也处于可自由拖放的任意高度。
 */
export function resolveInitialPetPosition(viewport: AssistantViewport, size: AssistantSize): AssistantPosition {
  const initialSaved = loadAssistantPosition()
  const maxY = Math.max(0, viewport.height - size.height)
  const initialFallback: AssistantPosition = {
    x: viewport.width - size.width,
    y: Math.round(maxY * ASSISTANT_PET_DEFAULT_Y_RATIO),
  }
  const persistedLastX = loadAssistantPetLastX()
  const initialPosition: AssistantPosition =
    initialSaved ?? (persistedLastX !== null ? { x: persistedLastX, y: initialFallback.y } : initialFallback)
  return clampAssistantPosition(initialPosition, size, viewport, 0)
}
