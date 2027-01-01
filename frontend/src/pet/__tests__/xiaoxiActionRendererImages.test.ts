import { clearDetachedWaveNoise } from '@/pet/xiaoxiActionRenderer'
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

it('训练装透明噪点按格清理，保留主体边缘且不跨格粘连', () => {
  const pixels = new Uint8ClampedArray(8 * 4)
  ;[0, 24, 38, 255, 22, 1, 200, 18].forEach((alpha, i) => { pixels[i * 4 + 3] = alpha })
  clearDetachedWaveNoise(pixels, 8, 1, 4)
  expect([...pixels.filter((_, i) => i % 4 === 3)]).toEqual([0, 24, 38, 255, 0, 0, 200, 18])
})
