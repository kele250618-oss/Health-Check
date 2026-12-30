export type OutfitId = 'sport' | 'training' | 'review' | 'rest';

export type PetAnimState = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'rest' | 'cheer';

export interface PetAnchor {
  x: number;
  y: number;
}

export interface PetFrameSnapshot {
  state: PetAnimState;
  outfitId: OutfitId;
  frameIndex: number;
  elapsedMs: number;
  x: number;
  y: number;
  scale: number;
  anchor: PetAnchor;
}

export interface AnimationConfig {
  row: number;
  frameCount: number;
  fps: number;
  loop: boolean;
}

export const DEFAULT_ANIM_CONFIGS: Record<PetAnimState, AnimationConfig> = {
  idle: { row: 0, frameCount: 4, fps: 6, loop: true },
  walk: { row: 1, frameCount: 6, fps: 10, loop: true },
  run: { row: 1, frameCount: 8, fps: 14, loop: true },
  jump: { row: 2, frameCount: 4, fps: 12, loop: false },
  fall: { row: 2, frameCount: 2, fps: 8, loop: true },
  rest: { row: 3, frameCount: 4, fps: 4, loop: true },
  cheer: { row: 3, frameCount: 6, fps: 10, loop: false },
};

/**
 * 宠物动画有限状态机
 * 核心原则：切换装扮（setOutfit）仅更新 outfitId，绝不重置 state / elapsedMs / frameIndex / 坐标。
 */
export class PetAnimationFSM {
  private state: PetAnimState = 'idle';
  private outfitId: OutfitId = 'sport';
  private elapsedMs = 0;
  private frameIndex = 0;
  private x = 0;
  private y = 0;
  private scale = 1;
  private readonly anchor: PetAnchor = { x: 0.5, y: 1.0 };
  private readonly configs: Record<PetAnimState, AnimationConfig>;

  constructor(initialOutfit: OutfitId = 'sport', configs = DEFAULT_ANIM_CONFIGS) {
    this.outfitId = initialOutfit;
    this.configs = configs;
  }

  public getOutfit(): OutfitId {
    return this.outfitId;
  }

  /**
   * 零闪烁换装：仅切换纹理 ID，保持当前动作进度、坐标和状态机不变
   */
  public setOutfit(nextOutfit: OutfitId): void {
    if (this.outfitId === nextOutfit) return;
    this.outfitId = nextOutfit;
  }

  public setState(nextState: PetAnimState): void {
    if (this.state === nextState) return;
    this.state = nextState;
    this.elapsedMs = 0;
    this.frameIndex = 0;
  }

  public setPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  public setScale(scale: number): void {
    // 强制等比缩放，避免跌落或切换动作时发生形变
    this.scale = Math.max(0.1, scale);
  }

  public update(deltaMs: number): void {
    const cfg = this.configs[this.state];
    this.elapsedMs += deltaMs;
    const frameDuration = 1000 / cfg.fps;
    const rawFrame = Math.floor(this.elapsedMs / frameDuration);

    if (cfg.loop) {
      this.frameIndex = rawFrame % cfg.frameCount;
    } else {
      this.frameIndex = Math.min(rawFrame, cfg.frameCount - 1);
    }
  }

  public getCurrentConfig(): AnimationConfig {
    return this.configs[this.state];
  }

  public getSnapshot(): PetFrameSnapshot {
    return {
      state: this.state,
      outfitId: this.outfitId,
      frameIndex: this.frameIndex,
      elapsedMs: this.elapsedMs,
      x: this.x,
      y: this.y,
      scale: this.scale,
      anchor: { ...this.anchor },
    };
  }
}
