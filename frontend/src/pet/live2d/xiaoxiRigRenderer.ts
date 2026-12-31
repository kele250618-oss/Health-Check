export interface RigPart {
  id: string
  name?: string
  group?: string
  role?: string
  zIndex: number
  pivot?: [number, number]
  src: string
  bounds?: { x: number; y: number; w: number; h: number }
  visible?: boolean
  opacity?: number
}

export interface RigDefinition {
  modelName: string
  canvasWidth: number
  canvasHeight: number
  headPivot?: [number, number]
  neckPivot?: [number, number]
  parts: RigPart[]
}

export interface RigDrawState {
  x: number
  y: number
  size: number
  facing: number // 1 = right, -1 = left
  timeMs: number
  walking: boolean
  walkPhase?: number
  blink: number // 0 = open, 1 = closed
  gazeX: number // -1..1
  gazeY: number // -1..1
  opacity?: number
}

export class XiaoxiRigRenderer {
  private rig: RigDefinition | null = null
  private images = new Map<string, HTMLImageElement>()
  private sortedParts: RigPart[] = []
  private loading = false
  private _ready = false

  get isReady() {
    return this._ready
  }

  async load(baseUrl = '/characters/xiaoxi'): Promise<boolean> {
    if (this._ready) return true
    if (this.loading) return false
    this.loading = true
    try {
      const res = await fetch(`${baseUrl}/rig.json`, { cache: 'force-cache' })
      if (!res.ok) return false
      const rig = (await res.json()) as RigDefinition
      if (!rig || !Array.isArray(rig.parts)) return false
      this.rig = rig
      this.sortedParts = [...rig.parts]
        .filter((p) => p.visible !== false && p.src)
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))

      const loads = this.sortedParts.map(
        (part) =>
          new Promise<void>((resolve) => {
            const url = part.src.startsWith('./')
              ? part.src.slice(1)
              : part.src.startsWith('/')
                ? part.src
                : `${baseUrl}/${part.src}`
            const img = new Image()
            img.crossOrigin = 'anonymous'
            img.onload = () => {
              this.images.set(part.id, img)
              resolve()
            }
            img.onerror = () => resolve()
            img.src = url
          }),
      )
      await Promise.all(loads)
      this._ready = this.images.size > 0
      return this._ready
    } catch {
      return false
    } finally {
      this.loading = false
    }
  }

  draw(ctx: CanvasRenderingContext2D, state: RigDrawState) {
    if (!this._ready || !this.rig) return
    const { canvasWidth, canvasHeight } = this.rig
    const scale = state.size / Math.max(canvasWidth, canvasHeight)
    const t = state.timeMs * 0.001

    const breath = Math.sin(t * 2.2) * 0.012
    const walkPhase = state.walking ? (state.walkPhase ?? t * 7.5) : 0
    const walkBounce = state.walking ? Math.abs(Math.sin(walkPhase)) * 6 : 0
    const legSwing = state.walking ? Math.sin(walkPhase) * 0.22 : 0
    const armSwing = state.walking ? Math.sin(walkPhase) * 0.18 : Math.sin(t * 2.0) * 0.03
    const headTilt = state.walking
      ? Math.sin(walkPhase) * 0.04
      : Math.sin(t * 1.4) * 0.02 + state.gazeX * 0.04
    const hairSway = state.walking
      ? Math.sin(walkPhase + 0.6) * 0.05
      : Math.sin(t * 1.8 + 0.5) * 0.025

    const closed = state.blink > 0.6

    ctx.save()
    ctx.globalAlpha = state.opacity ?? 1
    ctx.translate(state.x, state.y)
    // Flip horizontally when facing left (default rig faces front/slightly right)
    ctx.scale(state.facing < 0 ? -1 : 1, 1)

    // Soft grounded shadow
    ctx.save()
    ctx.fillStyle = 'rgba(20, 60, 56, 0.16)'
    const shadowW = state.size * (state.walking ? 0.24 - Math.abs(Math.sin(walkPhase)) * 0.03 : 0.24)
    ctx.beginPath()
    ctx.ellipse(0, -2, shadowW, state.size * 0.035, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // Scale and anchor bottom-center of rig to (0, 0)
    ctx.scale(scale * (1 - breath * 0.3), scale * (1 + breath))
    ctx.translate(-canvasWidth / 2, -canvasHeight - walkBounce)

    for (const part of this.sortedParts) {
      const img = this.images.get(part.id)
      if (!img) continue

      const id = part.id
      const isEyeOpenPart =
        (id.includes('eye_') && !id.includes('closed')) &&
        (id.includes('iris') || id.includes('sclera') || id.includes('highlight') || id.includes('lashes'))
      const isEyeClosedPart = id.includes('eye_') && id.includes('closed')

      if (closed && isEyeOpenPart) continue
      if (!closed && isEyeClosedPart) continue

      // Use closed mouth by default, skip alternate visemes
      if (id.startsWith('mouth_') && id !== 'mouth_closed') continue

      ctx.save()
      ctx.globalAlpha *= part.opacity ?? 1

      const px = part.pivot?.[0] ?? (part.bounds ? part.bounds.x + part.bounds.w / 2 : canvasWidth / 2)
      const py = part.pivot?.[1] ?? (part.bounds ? part.bounds.y + part.bounds.h / 2 : canvasHeight / 2)

      // Apply part-specific procedural animation
      if (id.includes('lower_body_L')) {
        ctx.translate(px, py)
        ctx.rotate(legSwing)
        ctx.translate(-px, -py)
      } else if (id.includes('lower_body_R')) {
        ctx.translate(px, py)
        ctx.rotate(-legSwing)
        ctx.translate(-px, -py)
      } else if (id.includes('arm_L') || id.includes('hand_L') || id.includes('smartwatch') || id.includes('tablet')) {
        ctx.translate(px, py)
        ctx.rotate(-armSwing)
        ctx.translate(-px, -py)
      } else if (id.includes('arm_R') || id.includes('hand_R')) {
        ctx.translate(px, py)
        ctx.rotate(armSwing)
        ctx.translate(-px, -py)
      } else if (
        part.group === 'hair' ||
        part.group === 'head' ||
        id.includes('face') ||
        id.includes('eye_') ||
        id.includes('brow') ||
        id.includes('mouth') ||
        id.includes('headband') ||
        id.includes('sprout') ||
        id.includes('hairpin') ||
        id.includes('wing_') ||
        id.includes('ear_cuff') ||
        id.includes('ahoge')
      ) {
        const hp = this.rig.headPivot ?? [canvasWidth / 2, canvasHeight * 0.47]
        ctx.translate(hp[0], hp[1])
        ctx.rotate(headTilt + (id.includes('hair') || id.includes('ahoge') ? hairSway * 0.5 : 0))
        ctx.translate(-hp[0], -hp[1])

        // Cursor gaze for irises & highlights
        if (id.includes('iris') || id.includes('highlight')) {
          ctx.translate(state.gazeX * 7, state.gazeY * 4)
        }
      } else if (id.includes('skirt')) {
        ctx.translate(px, py)
        ctx.rotate(state.walking ? Math.sin(walkPhase) * 0.05 : Math.sin(t * 2.0) * 0.015)
        ctx.translate(-px, -py)
      }

      if (part.bounds) {
        ctx.drawImage(img, part.bounds.x, part.bounds.y, part.bounds.w, part.bounds.h)
      } else {
        ctx.drawImage(img, 0, 0, canvasWidth, canvasHeight)
      }
      ctx.restore()
    }

    ctx.restore()
  }

  destroy() {
    this.images.clear()
    this.sortedParts = []
    this.rig = null
    this._ready = false
  }
}
