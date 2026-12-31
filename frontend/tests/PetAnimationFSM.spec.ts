import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import manifest from '../src/assets/mascot/xiaoxi/living/v4/spritesheet.json';
import { PET_ATLAS_META } from '../src/pet/animationConfig';
import timeline from '../src/pet/pet_timeline_v5.json';
import { PetAnimationFSM, type PetTimelineConfig } from '../src/pet/PetAnimationFSM';

const cfg = timeline as unknown as PetTimelineConfig;

describe('PetAnimationFSM v5', () => {
  it('checks the delivered PNG header, 32 frame rectangles, public URLs and every timeline edge', () => {
    const file = (url: string) => resolve('public', url.slice(1));
    const r = timeline.renderer;
    expect(PET_ATLAS_META.atlasUrl).toBe(r.atlasUrl);
    const png = readFileSync(file(r.atlasUrl));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 800]);
    const sheet = JSON.parse(readFileSync(file('/pet/v4/spritesheet.json'), 'utf8'));
    expect(sheet).toEqual(manifest);
    expect(sheet.meta).toMatchObject({ columns: 8, rows: 4, cellSize: { w: 200, h: 200 } });
    const cells = new Set<string>();
    for (const { frame: { x, y, w, h } } of Object.values(manifest.frames)) {
      expect([w, h, x % w, y % h]).toEqual([200, 200, 0, 0]);
      expect(x >= 0 && y >= 0 && x + w <= 1600 && y + h <= 800).toBe(true);
      cells.add(x + ',' + y);
    }
    expect(cells.size).toBe(32);
    // 17 个既有状态 + 新增拎起悬空状态 lifted。
    expect(Object.keys(cfg.states)).toHaveLength(18);
    for (const state of Object.values(timeline.states)) {
      expect(state.frames.length).toBeGreaterThan(0);
      for (const name of state.frames) {
        // lifted 帧属于新穿搭图集（public/assets/outfits/<id>/manifest.json），不在旧 v4 图集内。
        if (state === timeline.states.lifted) {
          expect(['lifted_1', 'lifted_2', 'lifted_3', 'lifted_4']).toContain(name);
          continue;
        }
        expect(Object.hasOwn(sheet.frames, name), name).toBe(true);
      }
      expect(existsSync(file(state.fallbackVideo)), state.fallbackVideo).toBe(true);
      if (state.nextState) expect(Object.hasOwn(cfg.states, state.nextState)).toBe(true);
    }
  });

  it('releases a near-ground grab and preserves the animation clock while dragging', () => {
    const fsm = new PetAnimationFSM(cfg);
    fsm.startDrag(100, 120);
    fsm.update(50);
    fsm.follow(260, 518, -1, 50);
    expect(fsm.getSnapshot()).toMatchObject({ stateElapsedMs: 50, facing: -1, vx: 3200 });
    fsm.releaseDrag();
    expect(fsm.getSnapshot()).toMatchObject({ state: 'idle', y: 520, vx: 0, vy: 0 });
  });

  it('keeps the blanket reachable after resize and wakes up from the sleep loop', () => {
    const fsm = new PetAnimationFSM(cfg);
    fsm.triggerSleepWithBlanket(9999);
    fsm.resize(280, 400);
    const phases = new Set<string>();
    for (let i = 0; i < 90; i++) phases.add(fsm.update(50).state);
    expect([...phases]).toEqual(['grab_blanket', 'cover_blanket', 'sleeping_loop']);
    expect(fsm.requestState('wake_up')).toBe(true);
    expect(fsm.requestState('walk')).toBe(false);
    for (let i = 0; i < 18; i++) fsm.update(50);
    expect(fsm.getSnapshot()).toMatchObject({ state: 'idle', x: 240, y: 400 });
  });

  it('runs every falling phase in order and clears residual velocity on landing', () => {
    const fsm = new PetAnimationFSM(cfg);
    fsm.startDrag(90, 10);
    const phases = new Set([fsm.getSnapshot().state]);
    fsm.releaseDrag();
    for (let i = 0; i < 100; i++) phases.add(fsm.update(50).state);
    expect([...phases]).toEqual([...timeline.interactions.drag_and_drop, 'idle']);
    expect(fsm.update(NaN)).toMatchObject({ y: 520, vy: 0 });
  });

  it('completes sleep_with_blanket chain from seek_blanket to sleeping_loop', () => {
    const fsm = new PetAnimationFSM(cfg, { initialX: 100, groundY: 500, boundsWidth: 800 });
    expect(fsm.triggerSleepWithBlanket(220)).toBe(true);
    for (let i = 0; i < 120; i++) {
      fsm.update(40);
    }
    expect(fsm.getSnapshot().state).toBe('sleeping_loop');
  });

  it('handles drag -> falling -> impact_fall -> recover -> idle', () => {
    const fsm = new PetAnimationFSM(cfg, { initialX: 300, groundY: 500, boundsWidth: 800 });
    fsm.startDrag(300, 100);
    expect(fsm.getSnapshot().state).toBe('grabbed');
    fsm.releaseDrag();
    expect(fsm.getSnapshot().state).toBe('falling');
    for (let i = 0; i < 120; i++) {
      fsm.update(40);
    }
    expect(fsm.getSnapshot().state).toBe('idle');
  });

  it('clamps deltaTime to maxDeltaTimeMs to prevent tunneling', () => {
    const fsm = new PetAnimationFSM(cfg, { initialX: 300, groundY: 500, boundsWidth: 800 });
    fsm.startDrag(300, 200);
    fsm.releaseDrag();
    const snap = fsm.update(10000);
    expect(snap.stateElapsedMs).toBe(cfg.renderer.maxDeltaTimeMs);
  });
});
