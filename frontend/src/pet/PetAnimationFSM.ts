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
}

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
    s.y = s.state === 'falling' || s.state === 'grabbed' ? Math.min(s.y, this.groundY) : this.groundY;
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
    Object.assign(this.snapshot, { state, stateElapsedMs: 0, frameIndex: 0, vx: 0, vy: 0, targetX });
  }

  public requestState(next: PetStateId, targetX?: number | null): boolean {
    const currentCfg = this.config.states[this.snapshot.state];
    const nextCfg = this.config.states[next];
    if (!nextCfg) return false;

    if (this.snapshot.state === next) {
      if (targetX !== undefined) this.snapshot.targetX = targetX;
      return true;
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
    if (this.snapshot.state !== 'grabbed') return;
    if (this.snapshot.y < this.groundY - 4) {
      this.enter('falling');
    } else {
      this.snapshot.y = this.groundY;
      this.enter('idle');
    }
  }

  public triggerSleepWithBlanket(blanketX: number): boolean {
    return this.requestState('seek_blanket', this.clampX(blanketX));
  }

  public update(rawDeltaMs: number): PetRuntimeSnapshot {
    const dtMs = Number.isFinite(rawDeltaMs) ? Math.max(0, Math.min(rawDeltaMs, this.config.renderer.maxDeltaTimeMs)) : 0;
    const dtSec = dtMs / 1000;
    const cfg = this.config.states[this.snapshot.state];

    this.snapshot.stateElapsedMs += dtMs;

    const frameDurationMs = 1000 / Math.max(1, cfg.fps);
    const totalFrames = Math.max(1, cfg.frames.length);
    if (cfg.loop) {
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
