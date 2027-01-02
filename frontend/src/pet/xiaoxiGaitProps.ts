import type { LoadedXiaoXiOutfit, XiaoXiOutfitPackId } from '@/config/xiaoxiOutfits'

// 同一坐标系下的握点，单位为 200px 站姿格像素，相对于脚底中心，y 向上。
type Grip = readonly [number, number]
type Track = readonly (Grip | null)[]
const left: Track = [[31,56],[3,50],[26,56],[13,51]]
const right: Track = [[33,57],[21,54],[28,56],[22,54]]
const sportTurn: Track = [[18,77],[35,58],[34,57],[34,56],[-18,77]]
const tracks: Partial<Record<XiaoXiOutfitPackId, Record<string, Track>>> = {
  sport: {
    walk_l: left, walk_r: right,
    turn_r2l: sportTurn, turn_l2r: [...sportTurn].reverse(),
    run_l: [null,null,[30,58],null,null,null,[30,58],null],
  },
  review: {
    walk_l: left, walk_r: right,
    turn_r2l: [[-3,46]], turn_l2r: [null,null,null,null,[-3,46]],
    run_r: [null,null,null,[37,72],null,null,null,[37,72]],
  },
  rest: {
    walk_l: left, walk_r: right,
    turn_r2l: [[-3,46]], turn_l2r: [null,null,null,null,[-3,46]],
    run_l: [[24,53],[-6,53],[22,54],[24,54],[24,53],[-6,53],[22,54],[24,54]],
    run_r: [[38,76],[29,64],[20,70],[28,71],[38,76],[29,64],[20,70],[28,71]],
    start_stop: [[30,47],[31,48],[29,46],[30,47],[30,47],[31,48],[29,46],[30,47]],
  },
}

export function gaitGrip(pack: XiaoXiOutfitPackId, key: string, index: number, fixed = false): Grip | null {
  // 返图中仍为空手的格子。其他格自带道具，不能再次叠加。
  if (fixed) {
    if (pack === 'sport' && key === 'walk_r' && index === 2) return [34, 55]
    if (pack === 'review' && key === 'run_r' && (index === 3 || index === 7)) return [39, 74]
    return null
  }
  return tracks[pack]?.[key]?.[index] ?? null
}

const props = new WeakMap<LoadedXiaoXiOutfit, HTMLCanvasElement>()
function idleProp(outfit: LoadedXiaoXiOutfit) {
  if (props.has(outfit)) return props.get(outfit)
  const { cellWidth, cellHeight, frames } = outfit.manifest
  const idle = frames.idle_1
  if (!idle || cellWidth !== 200 || cellHeight !== 200) return null
  const layer = document.createElement('canvas')
  layer.width = 36
  layer.height = 32
  const ctx = layer.getContext('2d')
  if (!ctx) return null
  // 只取手指以下的道具，留出袖口和裙摆。透明区域不清除底下的腿部。
  ctx.translate(-113, -130)
  ctx.clip(new Path2D(outfit.id === 'rest'
    ? 'M124 136 L129 134 L142 141 L142 159 L123 159 L122 144 Z'
    : 'M118 141 L126 137 L131 137 L145 131 L148 160 L122 160 Z'))
  ctx.drawImage(outfit.image, idle.col * 200, idle.row * 200, 200, 200, 0, 0, 200, 200)
  props.set(outfit, layer)
  return layer
}

export function drawGaitProp(ctx: CanvasRenderingContext2D, outfit: LoadedXiaoXiOutfit,
  key: string, index: number, x: number, y: number, size: number, fixed = false) {
  const grip = gaitGrip(outfit.id, key, index, fixed)
  if (!grip) return
  const image = idleProp(outfit)
  if (!image) return
  const scale = size / 200
  ctx.drawImage(image, x + (grip[0] - 15) * scale, y - (grip[1] + 7) * scale, 36 * scale, 32 * scale)
}


// v2 运动右跑在同一周期内交错使用正侧面和近正面头部。
// 沿帽领分界，仅复用本图同排的正侧面，保留下方每一格原有手脚和道具。
export function drawSportRunProfile(ctx: CanvasRenderingContext2D, image: CanvasImageSource,
  sx: number, sy: number, left: number, top: number, scale: number) {
  ctx.save()
  ctx.translate(left, top)
  ctx.scale(scale, scale)
  ctx.save()
  ctx.clip(new Path2D('M0 195 H113 L130 185 L175 193 L188 196 H336 V378 H0 Z'))
  ctx.drawImage(image, sx, sy, 336, 378, 0, 0, 336, 378)
  ctx.restore()
  ctx.clip(new Path2D('M0 196 H113 L130 186 L175 194 L188 197 H336 V0 H0 Z'))
  ctx.drawImage(image, 0, sy, 336, 200, 0, 0, 336, 200)
  ctx.restore()
}
