// 只复用同装扮、已校验版本的像素。坐标是原始单格内的袖口与领口位置。
export type WardrobeLayer = 'sportWave' | 'sportEdge' | 'trainingEdge' | 'restReminder'

export function prepareWardrobeLayer(kind: WardrobeLayer, base: HTMLImageElement, donor: HTMLImageElement) {
  if (base.src.includes('_unified.png') || base.src.includes('remind_rest_v3_')) return base
  const rest = kind === 'restReminder'
  const main = kind === 'sportWave'
  const w = rest ? 336 : 192
  const h = rest ? 378 : 448
  const columns = rest ? 4 : main ? 8 : 2
  if (base.naturalWidth !== columns * w || base.naturalHeight !== (rest ? 2 : 1) * h ||
      donor.naturalWidth !== (rest ? 384 : 1344) || donor.naturalHeight !== (rest ? 448 : 756) ||
      !(rest ? base : donor).src.includes('_v2_')) return base
  try {
    const sheet = document.createElement('canvas')
    sheet.width = base.naturalWidth
    sheet.height = base.naturalHeight
    sheet.dataset.source = base.src
    const ctx = sheet.getContext('2d')
    if (!ctx) return base
    ctx.drawImage(base, 0, 0)
    for (let i = 0; i < (rest || main ? 8 : 2); i++) {
      ctx.save()
      ctx.translate(i % columns * w, Math.floor(i / columns) * h)
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.clip()
      if (kind === 'trainingEdge') {
        // 保留起手、收手的手臂、头发及双脚，闭合拉链沿身体中线。
        ctx.clip(new Path2D('M71 292 L83 284 Q94 287 106 284 L119 292 L119 320 L127 351 L126 362 L110 362 L110 370 L96 370 L96 362 L63 362 L63 343 L70 318 Z'))
        ctx.translate(94, 285)
        ctx.scale(0.96, 0.96)
        ctx.drawImage(donor, -168, -194)
      } else if (rest) {
        // 原来的空手向外伸出，先移除手指，再从招手起手格沿袖口接入握杯的手。
        ctx.translate(0, [0,0,0,0,-1,0,1,1][i])
        ctx.clearRect(211, 267, 42, 22)
        ctx.clearRect(226, 261, 22, 9)
        ctx.translate(218, 265)
        ctx.scale(1.07, 1.07)
        ctx.clip(new Path2D('M-10 1 L7 -6 L35 6 L35 55 L-6 55 L-6 8 Z'))
        ctx.drawImage(donor, -142, -351)
      } else {
        // 运动装提醒 F0 有完整握持手和平板，按招手时手腕的小幅摆动定位。
        const dx = main ? [0,0,0,0,4,1,0,0][i] : -3 - i
        const dy = main ? [0,-1,0,-1,-3,1,0,0][i] : 0
        ctx.translate(144 + dx, 353 + dy)
        ctx.clearRect(-7, 2, 25, 19)
        ctx.scale(0.93, 0.93)
        ctx.clip(new Path2D('M-9 2 L5 -5 L12 2 L48 -9 L48 54 L-14 54 L-16 9 Z'))
        ctx.drawImage(donor, -220, -265)
      }
      ctx.restore()
    }
    return sheet
  } catch {
    return base
  }
}
