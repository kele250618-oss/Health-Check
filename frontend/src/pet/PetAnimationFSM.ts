import {
  XIAO_XI_OUTFIT_LIFTED_GRAB_MS,
  resolveXiaoXiOutfitLiftedState,
} from '@/config/xiaoxiOutfits'

export type PetStateId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'seek_blanket'
  | 'grab_blanket'
  | 'cover_blanket'
  | 'sleeping_loop'
  | 'wake_up'
  | 'grabbed'
  | 'lifted'
  | 'falling'
  | 'impact_fall'
  | 'recover'
  | 'greet_chat'
  | 'think_analyze'
  | 'emotions_happy'
  | 'emotions_negative'
  | 'exhausted_hydrate';

export interface PetStateConfig {
  priority: number;
  interruptible: boolean;
  loop: boolean;
  fps: number;
  durationMs?: number;
  moveSpeedPxPerSec?: number;
  gravityPxPerSec2?: number;
  bounceDamping?: number;
  frames: string[];
  fallbackVideo?: string;
  nextState: PetStateId | null;
}

export interface PetTimelineConfig {
  version: string;
  character: string;
  renderer: {
    maxDeltaTimeMs: number;
    defaultFps: number;
  };
  states: Record<PetStateId, PetStateConfig>;
  interactions: Record<string, string[]>;
}

export type PetLiftPhase = 'none' | 'grab' | 'left' | 'right' | 'hover' | 'falling'

export interface PetRuntimeSnapshot {
  state: PetStateId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  targetX: number | null;
  stateElapsedMs: number;
  frameIndex: number;
  /** 拎起状态当前帧键：lifted_1..4（非拎起时保留上一值/默认 lifted_1）。 */
  liftFrameKey: string;
  /** 拎起阶段：grab 惊讶抓起 / left 左晃 / right 右晃 / hover 闭眼悬停 / falling 松手落体中。 */
  liftPhase: PetLiftPhase;
  /** 进入拎起后的累计时长（ms）。 */
  liftElapsedMs: number;
  /** 最近水平速度（px/s，正值向右），无新输入时在 update 中衰减。 */
  liftVx: number;
  /** 动作锁：lifted 期间拒绝 walk / bump 等动作抢占。 */
  liftLocked: boolean;
}

/**
 * 全局帧步进上限（秒）：后台标签页切回、掉帧或主线程卡顿时，单次 update 最多推进 50ms，
 * 避免“一步跨多帧 + 位移瞬移”。FSM、巡逻控制器与渲染 rAF 共用同一上限。
 */
export const PET_DT_MAX_SECONDS = 0.05

/** 将原始毫秒间隔钳制到 [0, maxDeltaMs]（默认 50ms = 0.05s）；NaN/负数按 0 处理。 */
export function clampPetDeltaMs(rawDeltaMs: number, maxDeltaMs = PET_DT_MAX_SECONDS * 1000): number {
  if (!Number.isFinite(rawDeltaMs) || rawDeltaMs <= 0) return 0
  const safeMax = Number.isFinite(maxDeltaMs) && maxDeltaMs > 0 ? maxDeltaMs : PET_DT_MAX_SECONDS * 1000
  return Math.min(safeMax, rawDeltaMs)
}

/** 秒制版本：等价于 `Math.min(dt, 0.05)`，用于只接受秒的帧步进逻辑。 */
export function clampPetDeltaSeconds(rawDeltaSeconds: number, maxDeltaSeconds = PET_DT_MAX_SECONDS): number {
  if (!Number.isFinite(rawDeltaSeconds) || rawDeltaSeconds <= 0) return 0
  const safeMax = Number.isFinite(maxDeltaSeconds) && maxDeltaSeconds > 0 ? maxDeltaSeconds : PET_DT_MAX_SECONDS
  return Math.min(safeMax, rawDeltaSeconds)
}

/**
 * 小析散步/碰边转身的独立状态。
 *
 * 与普通行走帧区间严格拆分：
 * - WALK_LEFT / WALK_RIGHT：只允许 walk_l_1..3 / walk_r_1..3 四拍循环，绝不混入 bump/turn；
 * - BUMP_TURN_LEFT / BUMP_TURN_RIGHT：只允许 bump_*_brake / bump_*_pivot / turn_front / turn_* 帧；
 * - IDLE：不播放行走帧。
 *
 * 约定按“碰哪一侧边界”命名：BUMP_TURN_RIGHT = 右边界碰边后向左转，BUMP_TURN_LEFT = 左边界碰边后向右转。
 * 进入任一状态时 elapsed 与 frameIndex 必须归零，防止把上一状态的帧相位带入新状态造成跳帧。
 */
export const PET_PATROL_STATES = {
  IDLE: 'IDLE',
  WALK_LEFT: 'WALK_LEFT',
  WALK_RIGHT: 'WALK_RIGHT',
  BUMP_TURN_LEFT: 'BUMP_TURN_LEFT',
  BUMP_TURN_RIGHT: 'BUMP_TURN_RIGHT',
} as const

export type PetPatrolStateId = (typeof PET_PATROL_STATES)[keyof typeof PET_PATROL_STATES]
/** 独立转身状态直接常量（供状态机/控制器/测试按名引用）。 */
export const BUMP_TURN_LEFT = PET_PATROL_STATES.BUMP_TURN_LEFT
export const BUMP_TURN_RIGHT = PET_PATROL_STATES.BUMP_TURN_RIGHT
export const WALK_LEFT = PET_PATROL_STATES.WALK_LEFT
export const WALK_RIGHT = PET_PATROL_STATES.WALK_RIGHT
export const PET_PATROL_WALK_STATES: readonly PetPatrolStateId[] = [
  PET_PATROL_STATES.WALK_LEFT,
  PET_PATROL_STATES.WALK_RIGHT,
]
export const PET_PATROL_BUMP_TURN_STATES: readonly PetPatrolStateId[] = [
  PET_PATROL_STATES.BUMP_TURN_LEFT,
  PET_PATROL_STATES.BUMP_TURN_RIGHT,
]

export function isPetPatrolWalkState(state: PetPatrolStateId | null | undefined): boolean {
  return state === PET_PATROL_STATES.WALK_LEFT || state === PET_PATROL_STATES.WALK_RIGHT
}

export function isPetPatrolBumpTurnState(state: PetPatrolStateId | null | undefined): boolean {
  return state === PET_PATROL_STATES.BUMP_TURN_LEFT || state === PET_PATROL_STATES.BUMP_TURN_RIGHT
}

export function petPatrolStateForFacing(facing: 1 | -1): 'WALK_LEFT' | 'WALK_RIGHT' {
  return facing < 0 ? PET_PATROL_STATES.WALK_LEFT : PET_PATROL_STATES.WALK_RIGHT
}

/** 边界碰边 → 独立转身状态：右边界（rightToLeft）→ BUMP_TURN_RIGHT，左边界（leftToRight）→ BUMP_TURN_LEFT。 */
export function petPatrolBumpTurnStateForKind(kind: 'rightToLeft' | 'leftToRight'): 'BUMP_TURN_LEFT' | 'BUMP_TURN_RIGHT' {
  return kind === 'rightToLeft' ? PET_PATROL_STATES.BUMP_TURN_RIGHT : PET_PATROL_STATES.BUMP_TURN_LEFT
}

export function petPatrolTurnKindForState(state: PetPatrolStateId): 'rightToLeft' | 'leftToRight' | null {
  if (state === PET_PATROL_STATES.BUMP_TURN_RIGHT) return 'rightToLeft'
  if (state === PET_PATROL_STATES.BUMP_TURN_LEFT) return 'leftToRight'
  return null
}

/** 散步单帧间隔默认 100ms（10fps）；允许配置，但限制在安全区间 [80, 200]ms，防止过快抽搐/过慢拖影。 */
export const PET_PATROL_WALK_FRAME_MIN_MS = 80
export const PET_PATROL_WALK_FRAME_MAX_MS = 200
export const PET_PATROL_WALK_FRAME_MS = 100

export function clampPetPatrolWalkFrameMs(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return PET_PATROL_WALK_FRAME_MS
  return Math.min(PET_PATROL_WALK_FRAME_MAX_MS, Math.max(PET_PATROL_WALK_FRAME_MIN_MS, value))
}

export interface PetPatrolClockSnapshot {
  state: PetPatrolStateId
  elapsedMs: number
  frameIndex: number
  frameElapsedMs: number
  frameMs: number
}

/**
 * 巡逻动画时钟：只负责状态、帧累加器与帧索引，不参与位移积分（x 始终由 dt 连续推进）。
 * - 状态切换 `enter(next)`：若状态不同，强制 elapsed=0、frameIndex=0；
 * - 散步帧切换按钳制后的 dt 累加，默认 100ms/帧，dt ≤ 50ms，因此单步最多前进 1 帧、不会跨多帧；
 * - 转身状态的帧区间由 XIAOXI_PATROL_SEQUENCE 的逐帧时长独立采样。
 */
export class PetPatrolStateMachine {
  private current: PetPatrolStateId = PET_PATROL_STATES.IDLE
  private elapsed = 0
  private index = 0
  private walkFrameMsValue: number

  constructor(options: { walkFrameMs?: number } = {}) {
    this.walkFrameMsValue = clampPetPatrolWalkFrameMs(options.walkFrameMs)
  }

  get state(): PetPatrolStateId {
    return this.current
  }

  get frameMs(): number {
    return this.walkFrameMsValue
  }

  get elapsedMs(): number {
    return this.elapsed
  }

  get frameIndex(): number {
    return this.index
  }

  setWalkFrameMs(value: number): void {
    this.walkFrameMsValue = clampPetPatrolWalkFrameMs(value)
  }

  /** 切换状态；状态真正变化时重置 elapsed 与 frameIndex。 */
  enter(next: PetPatrolStateId): void {
    if (next === this.current) return
    this.current = next
    this.elapsed = 0
    this.index = 0
  }

  /** 清空帧累加器（暂停/拖拽/重新起步时使用），不改变当前状态。 */
  reset(): void {
    this.elapsed = 0
    this.index = 0
  }

  /**
   * 推进散步时钟；返回当前帧索引与拍内进度。dt 已钳制到 50ms，interval 已钳制到 [80,200]ms。
   * 仅 WALK_LEFT / WALK_RIGHT 状态会推进散步帧；BUMP_TURN_* 的帧区间由转身时序单独采样。
   */
  advanceWalk(rawDeltaMs: number, frameCount: number): PetPatrolClockSnapshot {
    if (!isPetPatrolWalkState(this.current)) return this.snapshot()
    const dtMs = clampPetDeltaMs(rawDeltaMs)
    const count = Math.max(1, Math.trunc(Number.isFinite(frameCount) ? frameCount : 1))
    if (dtMs > 0) this.elapsed += dtMs
    const frameMs = this.walkFrameMsValue
    this.index = Math.floor(this.elapsed / frameMs) % count
    return this.snapshot()
  }

  snapshot(): PetPatrolClockSnapshot {
    return {
      state: this.current,
      elapsedMs: this.elapsed,
      frameIndex: this.index,
      frameElapsedMs: this.elapsed % this.walkFrameMsValue,
      frameMs: this.walkFrameMsValue,
    }
  }
}

export class PetAnimationFSM {
  private readonly config: PetTimelineConfig;
  private snapshot: PetRuntimeSnapshot;
  private groundY: number;
  private boundsWidth: number;
  private margin = 40;
  /**
   * 外部位移驱动器（如 WalkController）接管时为 true：
   * update 只推进动画时钟/帧索引，不再自行积分 walk/run 位移或按边界翻转 facing。
   */
  public externalDriver = false;

  constructor(
    config: PetTimelineConfig,
    options?: { groundY?: number; boundsWidth?: number; initialX?: number; initialY?: number }
  ) {
    this.config = config;
    this.groundY = options?.groundY ?? 520;
    this.boundsWidth = options?.boundsWidth ?? 960;
    this.snapshot = {
      state: 'idle',
      x: options?.initialX ?? 240,
      y: options?.initialY ?? this.groundY,
      vx: 0,
      vy: 0,
      facing: 1,
      targetX: null,
      stateElapsedMs: 0,
      frameIndex: 0,
      liftFrameKey: 'lifted_1',
      liftPhase: 'none',
      liftElapsedMs: 0,
      liftVx: 0,
      liftLocked: false,
    };
  }

  public getSnapshot(): PetRuntimeSnapshot {
    return { ...this.snapshot };
  }

  private clampX(x: number): number {
    return Math.max(this.margin, Math.min(this.boundsWidth - this.margin, x));
  }

  public resize(width: number, groundY: number, margin = 40): void {
    this.boundsWidth = Math.max(1, width);
    this.margin = Math.min(this.boundsWidth / 2, margin);
    this.groundY = Math.max(0, groundY);
    const s = this.snapshot;
    s.x = this.clampX(s.x);
    if (s.targetX !== null) s.targetX = this.clampX(s.targetX);
    s.y = s.state === 'falling' || s.state === 'grabbed' || s.state === 'lifted'
      ? Math.min(s.y, this.groundY)
      : this.groundY;
  }

  /** 跟随已有悬浮入口，不重置抓起时的动画时钟。 */
  public follow(x: number, y: number, facing: 1 | -1, dtMs: number): void {
    const nextX = this.clampX(x);
    const nextY = Math.max(0, Math.min(this.groundY, y));
    const rate = dtMs > 0 ? 1000 / dtMs : 0;
    const s = this.snapshot;
    s.vx = (nextX - s.x) * rate;
    s.vy = (nextY - s.y) * rate;
    s.x = nextX;
    s.y = nextY;
    s.facing = facing;
  }

  private enter(state: PetStateId, targetX: number | null = null): void {
    Object.assign(this.snapshot, {
      state,
      stateElapsedMs: 0,
      frameIndex: 0,
      vx: 0,
      vy: 0,
      targetX,
      liftLocked: state === 'lifted',
      liftPhase: state === 'lifted' ? 'grab' : 'none',
      liftElapsedMs: 0,
      liftVx: 0,
    });
  }

  /** 动作锁：lifted 期间禁止 walk_* / bump_* 等其它动作抢占（仅允许显式 releaseLift 走 falling/idle）。 */
  public get liftActionLock(): boolean {
    return this.snapshot.state === 'lifted' && this.snapshot.liftLocked;
  }

  /** 按当前拎起时钟与水平速度刷新 lifted 帧索引（grab 120ms → 左/右晃 → 闭眼悬停）。 */
  private applyLiftFrame(): void {
    const state = resolveXiaoXiOutfitLiftedState({
      elapsedMs: this.snapshot.liftElapsedMs,
      vx: this.snapshot.liftVx,
    });
    this.snapshot.liftFrameKey = state.frameKey;
    this.snapshot.liftPhase = state.phase;
    const index = Number(state.frameKey.slice('lifted_'.length)) - 1;
    this.snapshot.frameIndex = Number.isFinite(index) && index >= 0 ? index : 0;
  }

  /** 进入拎起悬空（抓取瞬间播 lifted_1）：加动作锁并暂停其它动作，位置继续由跟随层写入。 */
  public startLift(pointerX: number, pointerY: number): void {
    this.enter('lifted');
    this.snapshot.liftLocked = true;
    this.snapshot.liftPhase = 'grab';
    this.snapshot.liftFrameKey = 'lifted_1';
    this.snapshot.frameIndex = 0;
    this.follow(pointerX, pointerY, this.snapshot.facing, 0);
  }

  /** 外部更新水平拖拽速度（px/s，正值向右）：立即按当前时钟重算帧（抓取帧窗口内仍保持 lifted_1）。 */
  public setLiftVelocity(vx: number): void {
    if (this.snapshot.state !== 'lifted') return;
    const value = Number.isFinite(vx) ? Math.max(-2400, Math.min(2400, vx)) : 0;
    this.snapshot.liftVx = value;
    if (this.snapshot.liftElapsedMs >= XIAO_XI_OUTFIT_LIFTED_GRAB_MS) this.applyLiftFrame();
  }

  /** 指针层已决策好的拎起帧键（与 XiaoXiRigCanvas 的 lifted_1..4 保持同帧）。 */
  public setLiftFrameKey(frameKey: string): void {
    if (this.snapshot.state !== 'lifted') return;
    if (!/^lifted_[1-4]$/.test(frameKey)) return;
    this.snapshot.liftFrameKey = frameKey;
    const index = Number(frameKey.slice('lifted_'.length)) - 1;
    this.snapshot.frameIndex = index;
    this.snapshot.liftPhase = index === 0 ? 'grab' : index === 1 ? 'left' : index === 2 ? 'right' : 'hover';
  }

  /**
   * 松手/取消：高于地面基线则进入 falling（重力 980px/s² 平滑落回地面基线，不瞬移），
   * 落地后按链条 impact_fall → recover → idle；已在地面则直接回到 idle。
   * 用于 lifted 拎起路径（旧 grabbed 自由悬浮路径 releaseDragInPlace 保留兼容）。
   */
  public releaseLift(): void {
    if (this.snapshot.state !== 'lifted') return;
    this.snapshot.liftLocked = false;
    if (this.snapshot.y < this.groundY - 4) {
      this.enter('falling');
      this.snapshot.liftPhase = 'falling';
      this.snapshot.liftFrameKey = 'lifted_1';
    } else {
      this.snapshot.y = this.groundY;
      this.enter('idle');
    }
  }

  public requestState(next: PetStateId, targetX?: number | null): boolean {
    const currentCfg = this.config.states[this.snapshot.state];
    const nextCfg = this.config.states[next];
    if (!nextCfg) return false;

    if (this.snapshot.state === next) {
      if (targetX !== undefined) this.snapshot.targetX = targetX;
      return true;
    }

    // 动作锁：lifted 拎起期间只允许维持 / 显式落入 falling，绝不被 walk_* / bump_* 等抢占。
    if (this.snapshot.state === 'lifted' && next !== 'lifted' && next !== 'falling') {
      return false;
    }

    if (!currentCfg.interruptible && nextCfg.priority <= currentCfg.priority) {
      return false;
    }

    if (this.snapshot.state !== 'idle' && nextCfg.priority < currentCfg.priority && next !== 'idle') {
      return false;
    }

    this.enter(next, targetX);
    return true;
  }

  public startDrag(pointerX: number, pointerY: number): void {
    this.enter('grabbed');
    this.follow(pointerX, pointerY, this.snapshot.facing, 0);
  }

  public releaseDrag(): void {
    if (this.snapshot.state !== 'grabbed') return
    if (this.snapshot.y < this.groundY - 4) {
      this.enter('falling');
    } else {
      this.snapshot.y = this.groundY;
      this.enter('idle');
    }
  }

  /**
   * 自由悬浮松手：保持当前抓取坐标直接回到 idle，不进入 falling/impact_fall。
   * 用于网页桌宠被放到页面任意位置后原地停留（而非强制坠回底部地面）。
   */
  public releaseDragInPlace(): void {
    if (this.snapshot.state !== 'grabbed') return;
    this.snapshot.vx = 0;
    this.snapshot.vy = 0;
    this.enter('idle');
  }

  public triggerSleepWithBlanket(blanketX: number): boolean {
    return this.requestState('seek_blanket', this.clampX(blanketX));
  }

  public update(rawDeltaMs: number): PetRuntimeSnapshot {
    // 统一 dt 钳制（默认 0.05s）：后台切回/掉帧时单步最多 50ms，绝不一次跨多帧或瞬移。
    const dtMs = clampPetDeltaMs(rawDeltaMs, Math.min(PET_DT_MAX_SECONDS * 1000, this.config.renderer.maxDeltaTimeMs));
    const dtSec = dtMs / 1000;
    const cfg = this.config.states[this.snapshot.state];

    this.snapshot.stateElapsedMs += dtMs;

    const frameDurationMs = 1000 / Math.max(1, cfg.fps);
    const totalFrames = Math.max(1, cfg.frames.length);
    if (this.snapshot.state === 'lifted') {
      // 帧索引与位移/朝向解耦：只由拎起时钟与水平速度驱动（120ms 惊讶 → 左/右晃 → 闭眼悬停）。
      this.snapshot.liftElapsedMs = Math.min(60000, this.snapshot.liftElapsedMs + dtMs);
      if (dtMs > 0) this.snapshot.liftVx *= Math.max(0, 1 - dtMs / 140);
      this.applyLiftFrame();
    } else if (cfg.loop) {
      this.snapshot.frameIndex = Math.floor(this.snapshot.stateElapsedMs / frameDurationMs) % totalFrames;
    } else {
      this.snapshot.frameIndex = Math.min(
        totalFrames - 1,
        Math.floor(this.snapshot.stateElapsedMs / frameDurationMs)
      );
    }

    if (this.snapshot.state === 'walk' || this.snapshot.state === 'run') {
      if (!this.externalDriver) {
        const speed = cfg.moveSpeedPxPerSec ?? 65;
        this.snapshot.vx = this.snapshot.facing * speed;
        this.snapshot.x += this.snapshot.vx * dtSec;
        if (this.snapshot.x <= this.margin) {
          this.snapshot.x = this.margin;
          this.snapshot.facing = 1;
        } else if (this.snapshot.x >= this.boundsWidth - this.margin) {
          this.snapshot.x = this.boundsWidth - this.margin;
          this.snapshot.facing = -1;
        }
      }
    } else if (this.snapshot.state === 'seek_blanket') {
      const targetX = this.snapshot.targetX ?? this.snapshot.x;
      const dx = targetX - this.snapshot.x;
      const speed = cfg.moveSpeedPxPerSec ?? 75;
      if (Math.abs(dx) <= speed * dtSec) {
        this.snapshot.x = targetX;
        this.enter(cfg.nextState ?? 'grab_blanket', targetX);
      } else {
        this.snapshot.facing = dx >= 0 ? 1 : -1;
        this.snapshot.vx = this.snapshot.facing * speed;
        this.snapshot.x += this.snapshot.vx * dtSec;
      }
    } else if (this.snapshot.state === 'falling') {
      const gravity = cfg.gravityPxPerSec2 ?? 980;
      this.snapshot.vy += gravity * dtSec;
      this.snapshot.y += this.snapshot.vy * dtSec;
      if (this.snapshot.y >= this.groundY) {
        this.snapshot.y = this.groundY;
        this.enter(cfg.nextState ?? 'impact_fall');
      }
    }

    if (!cfg.loop && cfg.durationMs && this.snapshot.stateElapsedMs >= cfg.durationMs) {
      this.enter(cfg.nextState ?? 'idle');
    }

    return this.getSnapshot();
  }
}
