import { afterEach, describe, expect, it, vi } from 'vitest'
import { PET_ATLAS_META } from '@/pet/animationConfig'
import { PetRenderer } from '@/pet/renderer'
import { xiaoXiWardrobeOutfitAtlas, xiaoXiWardrobeWaveStripCandidates } from '@/config/xiaoxiWardrobe'

/** 捕获 loadAtlas 的 URL 并模拟加载成功/失败，验证穿搭图集切换与失败保留旧图集。 */
function installImageMock() {
  const requests: string[] = []
  class MockImage {
    decoding = ''
    draggable = false
    naturalWidth = PET_ATLAS_META.width
    naturalHeight = PET_ATLAS_META.height
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    private current = ''

    get src(): string {
      return this.current
    }

    set src(value: string) {
      this.current = value
      requests.push(value)
      if (value.includes('/broken/')) this.onerror?.()
      else this.onload?.()
    }

    decode(): Promise<void> {
      return Promise.resolve()
    }
  }
  vi.stubGlobal('Image', MockImage as unknown as typeof Image)
  return requests
}

function installCanvasContextMock() {
  const context = {
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('PetRenderer 穿搭图集切换', () => {
  it('webp 图集加载成功后可切换到另一套；失败时保留旧图集', async () => {
    const requests = installImageMock()
    installCanvasContextMock()
    const canvas = document.createElement('canvas')
    const renderer = new PetRenderer(canvas)
    const sport = xiaoXiWardrobeOutfitAtlas('sport')
    const casual = xiaoXiWardrobeOutfitAtlas('casual')

    expect(await renderer.loadAtlas(sport.webp)).toBe(true)
    expect(renderer.hasAtlas).toBe(true)
    expect((renderer as unknown as { atlasUrl: string | null }).atlasUrl).toBe(sport.webp)

    expect(await renderer.loadAtlas('/broken/atlas.webp')).toBe(false)
    expect(renderer.hasAtlas).toBe(true)
    expect((renderer as unknown as { atlasUrl: string | null }).atlasUrl).toBe(sport.webp)

    expect(await renderer.loadAtlas(casual.webp)).toBe(true)
    expect((renderer as unknown as { atlasUrl: string | null }).atlasUrl).toBe(casual.webp)
    expect(requests).toContain(casual.webp)
    renderer.destroy()
  })

  it('初始图集失败后仍可在后续 outfit 图集可用时恢复绘制', async () => {
    installImageMock()
    installCanvasContextMock()
    const renderer = new PetRenderer(document.createElement('canvas'))

    expect(await renderer.loadAtlas('/broken/sport.webp')).toBe(false)
    expect(renderer.hasAtlas).toBe(false)

    const trainingPng = xiaoXiWardrobeOutfitAtlas('casual').png
    expect(await renderer.loadAtlas(trainingPng)).toBe(true)
    expect(renderer.hasAtlas).toBe(true)
    expect((renderer as unknown as { atlasUrl: string | null }).atlasUrl).toBe(trainingPng)
    renderer.destroy()
  })

  it('8 帧招手条图（1600×200）独立加载：失败保留旧条图，clearWaveAtlas 后回退旧图集', async () => {
    const requests: string[] = []
    class WaveImage {
      decoding = ''
      draggable = false
      naturalWidth = 1600
      naturalHeight = 200
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      private current = ''
      get src(): string {
        return this.current
      }
      set src(value: string) {
        this.current = value
        requests.push(value)
        if (value.includes('/broken/')) this.onerror?.()
        else this.onload?.()
      }
      decode(): Promise<void> {
        return Promise.resolve()
      }
    }
    vi.stubGlobal('Image', WaveImage as unknown as typeof Image)
    installCanvasContextMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    const [sportWebp] = xiaoXiWardrobeWaveStripCandidates('sport')
    const [studyWebp] = xiaoXiWardrobeWaveStripCandidates('study')

    expect(await renderer.loadWaveAtlas(sportWebp)).toBe(true)
    expect(renderer.hasWave).toBe(true)
    expect((renderer as unknown as { waveUrl: string | null }).waveUrl).toBe(sportWebp)
    expect((renderer as unknown as { waveFrames: HTMLCanvasElement[] }).waveFrames).toHaveLength(8)

    expect(await renderer.loadWaveAtlas('/broken/wave-strip.webp')).toBe(false)
    expect(renderer.hasWave).toBe(true)
    expect((renderer as unknown as { waveUrl: string | null }).waveUrl).toBe(sportWebp)

    expect(await renderer.loadWaveAtlas(studyWebp)).toBe(true)
    expect((renderer as unknown as { waveUrl: string | null }).waveUrl).toBe(studyWebp)
    expect(requests).toEqual([sportWebp, '/broken/wave-strip.webp', studyWebp])

    renderer.clearWaveAtlas()
    expect(renderer.hasWave).toBe(false)
    renderer.destroy()
  })

  it('招手条图尺寸不符时拒绝应用，避免 32 帧大图图集被误当 8×1 条图', async () => {
    installImageMock()
    installCanvasContextMock()
    const renderer = new PetRenderer(document.createElement('canvas'))
    expect(await renderer.loadWaveAtlas('/pet/wave/sport/wave-strip.webp')).toBe(false)
    expect(renderer.hasWave).toBe(false)
    renderer.destroy()
  })
})
