import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_MASCOT_ASSETS,
  ASSISTANT_MASCOT_ASSET_VERSION,
  ASSISTANT_MASCOT_STATES,
  ASSISTANT_OUTFIT_AVATAR_VERSION,
} from '@/utils/assistant'
import { ASSISTANT_OUTFITS, assistantOutfitAsset } from '@/utils/assistantWardrobe'

const ASSISTANT_ROOT = resolve(process.cwd(), 'public/static/assistant')

function readPngHeader(path: string) {
  const buf = readFileSync(path)
  expect(buf.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
    size: buf.length,
    sha256: createHash('sha256').update(buf).digest('hex').slice(0, 12),
  }
}

describe('小析四态头像资源（public/static/assistant）：统一为 Q 版头肩圆形徽章', () => {
  it('版本号已切到新版头像素材，四态 URL 均带新版本号且指向同名 PNG', () => {
    expect(ASSISTANT_MASCOT_ASSET_VERSION).toBe('q7-20261231')
    for (const state of ASSISTANT_MASCOT_STATES) {
      expect(ASSISTANT_MASCOT_ASSETS[state]).toBe(
        `/static/assistant/xiaoxi-${state}.png?v=${ASSISTANT_MASCOT_ASSET_VERSION}`,
      )
    }
  })

  it('四张头像均为 512×512 RGBA 透明底 PNG，内容非空且互不重复', () => {
    const hashes = new Set<string>()
    for (const state of ASSISTANT_MASCOT_STATES) {
      const path = resolve(ASSISTANT_ROOT, `xiaoxi-${state}.png`)
      expect(existsSync(path), path).toBe(true)
      const header = readPngHeader(path)
      expect(header.width, state).toBe(512)
      expect(header.height, state).toBe(512)
      expect(header.bitDepth, state).toBe(8)
      expect(header.colorType, state).toBe(6) // RGBA
      expect(header.size, state).toBeGreaterThan(100_000)
      hashes.add(header.sha256)
    }
    expect(hashes.size).toBe(4)
  })
})

describe('小析按穿搭 Q 版头像资源（public/static/assistant/outfits/<pack>）：四套穿搭 × 四态统一头像', () => {
  const PACKS = ['sport', 'training', 'review', 'rest'] as const

  it('训练/复习/休息装绑定按穿搭生成的头像 URL（带版本号），运动装沿用既有默认 Q 版头像', () => {
    expect(ASSISTANT_OUTFIT_AVATAR_VERSION).toBe('q8-20270101')
    for (const outfit of ASSISTANT_OUTFITS) {
      for (const state of ASSISTANT_MASCOT_STATES) {
        const src = assistantOutfitAsset(outfit.id, state)
        if (outfit.id === 'default-sport') {
          expect(src).toBe(ASSISTANT_MASCOT_ASSETS[state])
        } else {
          expect(src).toContain(`/static/assistant/outfits/${outfit.id}/xiaoxi-${state}.png?v=${ASSISTANT_OUTFIT_AVATAR_VERSION}`)
        }
      }
    }
    expect(assistantOutfitAsset('training', 'idle')).toContain('/outfits/training/')
    expect(assistantOutfitAsset('review', 'idle')).toContain('/outfits/review/')
    expect(assistantOutfitAsset('rest', 'idle')).toContain('/outfits/rest/')
  })

  it('按穿搭头像均为 512×512 RGBA 透明底 PNG、互不重复，且与桌宠同素材族（非旧全身插画）', () => {
    const hashes = new Set<string>()
    for (const pack of PACKS) {
      for (const state of ASSISTANT_MASCOT_STATES) {
        const path = resolve(ASSISTANT_ROOT, 'outfits', pack, `xiaoxi-${state}.png`)
        expect(existsSync(path), path).toBe(true)
        const header = readPngHeader(path)
        expect(header.width, `${pack}/${state}`).toBe(512)
        expect(header.height, `${pack}/${state}`).toBe(512)
        expect(header.bitDepth).toBe(8)
        expect(header.colorType).toBe(6)
        expect(header.size).toBeGreaterThan(80_000)
        hashes.add(header.sha256)
      }
    }
    expect(hashes.size).toBe(16)
  })
})
