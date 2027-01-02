import { describe, expect, it } from 'vitest'
import { gaitGrip } from '../xiaoxiGaitProps'

describe('小析步态持物补偿', () => {
  it('左右侧身只使用四个原始步态握点，训练装保持空手', () => {
    for (const side of ['walk_l', 'walk_r']) {
      for (const pack of ['sport', 'rest', 'review'] as const) {
        for (let i = 0; i < 4; i++) expect(gaitGrip(pack, side, i)).not.toBeNull()
        expect(gaitGrip(pack, side, 4)).toBeNull()
      }
      expect(gaitGrip('training', side, 0)).toBeNull()
    }
  })

  it('反向转身复用相同物理格的握点', () => {
    for (const pack of ['sport', 'training', 'rest', 'review'] as const) {
      for (let i = 0; i < 5; i++) {
        expect(gaitGrip(pack, 'turn_l2r', i)).toEqual(gaitGrip(pack, 'turn_r2l', 4 - i))
      }
    }
  })

  it('跑姿只给缺道具格补图，原图已有物品时不重复绘制', () => {
    for (let i = 0; i < 8; i++) {
      expect(Boolean(gaitGrip('sport', 'run_l', i))).toBe(i === 2 || i === 6)
      expect(Boolean(gaitGrip('review', 'run_r', i))).toBe(i === 3 || i === 7)
      for (const key of ['run_l', 'run_r', 'start_stop']) {
        expect(gaitGrip('rest', key, i)).not.toBeNull()
        expect(gaitGrip('training', key, i)).toBeNull()
      }
      expect(gaitGrip('sport', 'run_r', i)).toBeNull()
      expect(gaitGrip('review', 'run_l', i)).toBeNull()
    }
  })
})

it('返图只补运动装右走第三格和复习装右跑 F3、F7', () => {
  const overlay: string[] = []
  for (const pack of ['sport','review','rest'] as const) {
    for (const key of ['walk_l','walk_r','turn_r2l','turn_l2r','run_l','run_r']) {
      for (let i = 0; i < 8; i++) {
        if (gaitGrip(pack,key,i,true)) overlay.push([pack,key,i].join('/'))
      }
    }
  }
  expect(overlay).toEqual(['sport/walk_r/2','review/run_r/3','review/run_r/7'])
})
