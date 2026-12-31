import { describe, expect, it } from 'vitest'
import {
  resolveLoadedXiaoXiActionImage,
  type LoadedXiaoXiActionImages,
} from '@/pet/xiaoxiActionRenderer'

function fakeImage(id: string): HTMLImageElement {
  return { id } as unknown as HTMLImageElement
}

describe('行动流图片：按穿搭选择 wave 变体', () => {
  const base = fakeImage('wave-base')
  const variants = {
    sport: fakeImage('wave-sport'),
    training: fakeImage('wave-training'),
    review: fakeImage('wave-review'),
    rest: fakeImage('wave-rest'),
  }
  const loaded: LoadedXiaoXiActionImages = {
    images: { wave: base },
    outfitImages: { wave: variants },
  }

  it('四套穿搭分别命中自己的 8 帧变体', () => {
    for (const outfit of ['sport', 'training', 'review', 'rest'] as const) {
      expect(resolveLoadedXiaoXiActionImage(loaded, 'wave', outfit)).toBe(variants[outfit])
    }
  })

  it('未命中的穿搭/空 outfit 回退基础图，图片未加载返回 null', () => {
    expect(resolveLoadedXiaoXiActionImage(loaded, 'wave', 'unknown')).toBe(base)
    expect(resolveLoadedXiaoXiActionImage(loaded, 'wave', null)).toBe(base)
    expect(resolveLoadedXiaoXiActionImage(loaded, 'happy', 'sport')).toBeNull()
    expect(resolveLoadedXiaoXiActionImage(null, 'wave', 'sport')).toBeNull()
  })
})
