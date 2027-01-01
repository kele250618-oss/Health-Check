import { XIAO_XI_ACTION_LIBRARY, isXiaoXiActionFlowId, type XiaoXiActionFlowId } from '@/config/xiaoxiActionFlow'

/**
 * 小析「自动散步期间的自主动作」调度规则（纯 TS，便于单测与后续小程序复用）。
 *
 * 目标：小析在自动散步（`framePreset === 'auto'` 且处于巡逻状态）时，无需用户点击或悬停，
 * 每隔一段随机安静期自动播放一条当前穿搭可用的行动流动作（打招呼 / 欢呼 / 提醒 / 低落 / 招手），
 * 播完即回到散步，不打断用户交互（悬停、拖拽、菜单、抽屉、提醒等由调用方 guard 排除）。
 *
 * 约束：
 * - 只从 `XIAO_XI_ACTION_LIBRARY` 中选择 `loop: false` 的行动流，保证播完一定会结束；
 * - 最近 `XIAO_XI_AUTO_ACTION_HISTORY_SIZE` 条不重复，避免连续复读同一动作；
 * - 安静期沿用行为大脑的 8–20s 区间，与既有「防重复 / 不打扰」节奏保持一致。
 */

/** 自动散步期间允许自主播放的行动流（均为单次播放，不包含应援 cheer）。 */
export const XIAO_XI_AUTO_ACTION_IDS: readonly XiaoXiActionFlowId[] = [
  'neutral_wave',
  'happy',
  'angry_pout',
  'sad',
  'wave',
]

/** 与 PET_BEHAVIOR_QUIET_MIN_MS / MAX 对齐：安静期 8–20 秒。 */
export const XIAO_XI_AUTO_ACTION_QUIET_MIN_MS = 8_000
export const XIAO_XI_AUTO_ACTION_QUIET_MAX_MS = 20_000
export const XIAO_XI_AUTO_ACTION_HISTORY_SIZE = 2

/** 基础权重：正向招呼/欢呼更常见，提醒与低落低频出现。 */
export const XIAO_XI_AUTO_ACTION_WEIGHTS: Readonly<Record<XiaoXiActionFlowId, number>> = {
  neutral_wave: 3,
  happy: 3,
  angry_pout: 1,
  sad: 1,
  wave: 3,
  cheer: 0,
  focus: 0,
  remind: 0,
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(0.999999, Math.max(0, value))
}

/** 过滤出配置库中真实存在且为单次播放的自动动作候选。 */
export function listAutoPlayableActionIds(
  library: Partial<Record<string, { loop?: boolean }>> = XIAO_XI_ACTION_LIBRARY,
): XiaoXiActionFlowId[] {
  return XIAO_XI_AUTO_ACTION_IDS.filter((id) => {
    const action = library[id]
    return action?.loop === false
  })
}

/**
 * 抽取下一条自主行动流：
 * - 最近 `historySize` 条权重为 0（窗口内不重复）；
 * - 候选耗尽时先放开较早的记录，只有同类动作时本轮留空；
 * - 返回 null 表示没有可播放的动作（通常只有库配置异常时）。
 */
export function nextXiaoXiAutoAction(
  recent: readonly string[] = [],
  rng: () => number = Math.random,
  candidates: readonly XiaoXiActionFlowId[] = listAutoPlayableActionIds(),
): XiaoXiActionFlowId | null {
  if (candidates.length === 0) return null
  // 两个招手 ID 使用同一冷却组，候选缩小时也不连续复读。
  const family = (id: string) => id === 'neutral_wave' ? 'wave' : id
  const history = recent.slice(-XIAO_XI_AUTO_ACTION_HISTORY_SIZE).map(family)
  const available = candidates.filter(id => family(id) !== history[history.length - 1])
  if (!available.length) return null
  const fresh = available.filter(id => !history.includes(family(id)))
  const pool = fresh.length ? fresh : available
  const weighted = pool.map((id) => ({
    id,
    weight: Math.max(0.0001, XIAO_XI_AUTO_ACTION_WEIGHTS[id] ?? 1),
  }))
  const total = weighted.reduce((sum, item) => sum + item.weight, 0)
  let roll = clamp01(rng()) * total
  for (const item of weighted) {
    roll -= item.weight
    if (roll < 0) return item.id
  }
  return weighted[weighted.length - 1]?.id ?? null
}

/** 下一次自动动作前的随机安静期（8–20s，含端点且受 rng 控制）。 */
export function nextXiaoXiAutoActionQuietMs(
  rng: () => number = Math.random,
  range: readonly [number, number] = [XIAO_XI_AUTO_ACTION_QUIET_MIN_MS, XIAO_XI_AUTO_ACTION_QUIET_MAX_MS],
): number {
  const min = Math.max(0, Number.isFinite(range[0]) ? range[0] : XIAO_XI_AUTO_ACTION_QUIET_MIN_MS)
  const max = Math.max(min, Number.isFinite(range[1]) ? range[1] : XIAO_XI_AUTO_ACTION_QUIET_MAX_MS)
  return Math.min(max, Math.max(min, Math.round(min + clamp01(rng()) * (max - min))))
}

/** 校验指定 id 是否可作为自动动作（配置存在、loop=false、在自动候选池内）。 */
export function isAutoPlayableAction(id: unknown): id is XiaoXiActionFlowId {
  return (
    typeof id === 'string' &&
    isXiaoXiActionFlowId(id) &&
    XIAO_XI_AUTO_ACTION_IDS.includes(id) &&
    XIAO_XI_ACTION_LIBRARY[id].loop === false
  )
}
