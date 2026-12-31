/**
 * 供 `src/pet/live2d/` 下通用 Live2D 辅助模块复用的最小类型定义。
 * 这些辅助模块当前未接入小析 Rig 渲染主链路（Rig 使用 `xiaoxiRigRenderer.ts` / `rig.json`），
 * 但会参与 `vue-tsc --noEmit` 全量类型检查。
 */
export type ParamId = string
export type ParamValues = Record<string, number>
export interface ExpressionPreset {
  id: string
  [key: string]: unknown
}
