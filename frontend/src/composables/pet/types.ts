/** 小析桌宠 composable 子模块共享的轻量类型（不依赖 useXiaoXiPet.ts，避免模块反向依赖）。 */

/** 桌宠气泡语义类型（悬停 / 摸摸头 / 闹钟 / 信息 / 对话 / 关怀 / 鼓励）。 */
export type PetBubbleKind = 'hover' | 'pat' | 'alarm' | 'info' | 'chat' | 'care' | 'cheer'

/** 拖拽/悬停/点击/睡眠等交互打断类型（与 utils/petBehavior 的 PetBehaviorInterruptKind 对齐）。 */
export type PetInteractionInterrupt = 'drag' | 'click' | 'sleep' | 'reminder-weather' | 'reminder-todo'
