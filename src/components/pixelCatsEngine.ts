import {
  ANIM,
  CAT_TUNING,
  PIXEL_CAT_SHEETS,
  SPRITE,
  WORLD,
  type AnimRow,
  type CatId,
} from './pixelCatsConfig'

type Behavior =
  | 'idle'
  | 'blink'
  | 'walk'
  | 'run'
  | 'sit'
  | 'sleep'
  | 'stretch'
  | 'paw'
  | 'jump'
  | 'watch'

type CatState = {
  id: CatId
  x: number
  yLift: number
  facing: 1 | -1
  behavior: Behavior
  anim: AnimRow
  frame: number
  frameT: number
  distance: number
  targetX: number | null
  holdUntil: number
  speed: number
  z: number
  sheet: HTMLImageElement
  displaySize: number
  walkSpeed: number
  runSpeed: number
  stridePx: number
  restBias: number
  curiosity: number
  called: boolean
}

type PointerSeed = {
  x: number
  y: number
  t: number
  target: EventTarget | null
}

const FRAME_MS: Record<Behavior, number> = {
  idle: 220,
  blink: 140,
  walk: 0,
  run: 0,
  sit: 160,
  sleep: 520,
  stretch: 200,
  paw: 180,
  jump: 120,
  watch: 240,
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function rand(min: number, max: number) {
  return min + Math.random() * (max - min)
}

function pick<T>(items: readonly T[]) {
  return items[Math.floor(Math.random() * items.length)]!
}

function isInteractive(el: EventTarget | null) {
  if (!(el instanceof Element)) return false
  return Boolean(
    el.closest(
      'a,button,input,textarea,select,label,summary,option,[role="button"],[role="link"],[role="textbox"],[contenteditable="true"],.panel-overlay,.panel,.password-gate,.need-me-launch,.official-date',
    ),
  )
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load ${src}`))
    img.src = src
  })
}

export class PixelCatsEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private cats: CatState[] = []
  private raf = 0
  private last = 0
  private hidden = false
  private keyboardHidden = false
  private reducedMotion = false
  private floorY = 0
  private viewW = 0
  private viewH = 0
  private pointer: PointerSeed | null = null
  private disposed = false
  private phone = false

  private onResize = () => this.layout(true)
  private onVisibility = () => {
    if (document.hidden) {
      this.hidden = true
      this.stopLoop()
    } else {
      this.hidden = false
      this.last = performance.now()
      this.startLoop()
    }
  }
  private onMotion = (event: MediaQueryListEvent | MediaQueryList) => {
    this.reducedMotion = event.matches
    if (this.reducedMotion) {
      for (const cat of this.cats) this.forceRest(cat)
    }
  }
  private motionQuery: MediaQueryList | null = null

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    this.pointer = {
      x: event.clientX,
      y: event.clientY,
      t: performance.now(),
      target: event.target,
    }
  }

  private onPointerUp = (event: PointerEvent) => {
    const seed = this.pointer
    this.pointer = null
    if (!seed || event.button !== 0) return
    if (isInteractive(seed.target) || isInteractive(event.target)) return
    const dx = event.clientX - seed.x
    const dy = event.clientY - seed.y
    if (Math.hypot(dx, dy) > WORLD.tapSlopPx) return
    if (performance.now() - seed.t > 700) return
    this.callNearest(event.clientX)
  }

  private onViewport = () => this.layout(true)

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable')
    this.canvas = canvas
    this.ctx = ctx
  }

  async start() {
    const [golden, tortie] = await Promise.all([
      loadImage(PIXEL_CAT_SHEETS.golden),
      loadImage(PIXEL_CAT_SHEETS.tortie),
    ])
    if (this.disposed) return

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.reducedMotion = this.motionQuery.matches
    this.motionQuery.addEventListener('change', this.onMotion)

    this.layout(false)
    this.cats = [
      this.makeCat('golden', golden, CAT_TUNING.golden.startXRatio * this.viewW, 1),
      this.makeCat('tortie', tortie, CAT_TUNING.tortie.startXRatio * this.viewW, 0),
    ]
    this.separateStarts()
    if (this.reducedMotion) {
      for (const cat of this.cats) this.forceRest(cat)
    } else {
      for (const cat of this.cats) this.scheduleNext(cat, performance.now() + rand(400, 1800))
    }

    window.addEventListener('resize', this.onResize)
    window.visualViewport?.addEventListener('resize', this.onViewport)
    window.visualViewport?.addEventListener('scroll', this.onViewport)
    document.addEventListener('visibilitychange', this.onVisibility)
    document.addEventListener('pointerdown', this.onPointerDown, true)
    document.addEventListener('pointerup', this.onPointerUp, true)

    this.last = performance.now()
    this.startLoop()
  }

  dispose() {
    this.disposed = true
    this.stopLoop()
    window.removeEventListener('resize', this.onResize)
    window.visualViewport?.removeEventListener('resize', this.onViewport)
    window.visualViewport?.removeEventListener('scroll', this.onViewport)
    document.removeEventListener('visibilitychange', this.onVisibility)
    document.removeEventListener('pointerdown', this.onPointerDown, true)
    document.removeEventListener('pointerup', this.onPointerUp, true)
    this.motionQuery?.removeEventListener('change', this.onMotion)
  }

  private makeCat(
    id: CatId,
    sheet: HTMLImageElement,
    x: number,
    z: number,
  ): CatState {
    const tuning = CAT_TUNING[id]
    const size = this.phone ? WORLD.phoneDisplaySize : tuning.displaySize
    const speedScale = this.phone ? WORLD.phoneWalkSpeedScale : 1
    return {
      id,
      x,
      yLift: 0,
      facing: id === 'golden' ? 1 : -1,
      behavior: 'idle',
      anim: ANIM.idle,
      frame: 0,
      frameT: 0,
      distance: 0,
      targetX: null,
      holdUntil: 0,
      speed: 0,
      z,
      sheet,
      displaySize: size,
      walkSpeed: tuning.walkSpeed * speedScale,
      runSpeed: tuning.runSpeed * speedScale,
      stridePx: tuning.stridePx,
      restBias: tuning.restBias,
      curiosity: tuning.curiosity,
      called: false,
    }
  }

  private separateStarts() {
    if (this.cats.length < 2) return
    const [a, b] = this.cats
    if (Math.abs(a.x - b.x) >= WORLD.minSeparation) return
    const mid = this.viewW / 2
    a.x = clamp(mid - WORLD.minSeparation, this.minX(a), this.maxX(a))
    b.x = clamp(mid + WORLD.minSeparation, this.minX(b), this.maxX(b))
  }

  private layout(preserve: boolean) {
    const vv = window.visualViewport
    const nextW = Math.round(vv?.width ?? window.innerWidth)
    const nextH = Math.round(vv?.height ?? window.innerHeight)
    const offsetTop = vv?.offsetTop ?? 0
    const layoutH = window.innerHeight
    const shrink = layoutH - nextH - offsetTop
    const wasKeyboard = this.keyboardHidden
    this.keyboardHidden = shrink > WORLD.keyboardShrinkPx

    const prevW = this.viewW || nextW
    const phone = nextW <= 600 || (nextH <= 430 && nextW > nextH)
    const phoneChanged = phone !== this.phone
    this.phone = phone
    this.viewW = nextW
    this.viewH = nextH
    this.floorY = nextH - WORLD.floorInset

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = Math.max(1, Math.round(nextW * dpr))
    this.canvas.height = Math.max(1, Math.round(nextH * dpr))
    this.canvas.style.width = `${nextW}px`
    this.canvas.style.height = `${nextH}px`
    this.canvas.style.transform = `translateY(${offsetTop}px)`
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.ctx.imageSmoothingEnabled = false

    if (preserve && this.cats.length) {
      for (const cat of this.cats) {
        const tuning = CAT_TUNING[cat.id]
        const size = this.phone ? WORLD.phoneDisplaySize : tuning.displaySize
        const speedScale = this.phone ? WORLD.phoneWalkSpeedScale : 1
        if (phoneChanged) {
          cat.displaySize = size
          cat.walkSpeed = tuning.walkSpeed * speedScale
          cat.runSpeed = tuning.runSpeed * speedScale
        }
        const ratio = prevW > 0 ? cat.x / prevW : 0.5
        cat.x = clamp(ratio * nextW, this.minX(cat), this.maxX(cat))
        if (cat.targetX != null) {
          cat.targetX = clamp(cat.targetX, this.minX(cat), this.maxX(cat))
        }
      }
    }

    if (wasKeyboard && !this.keyboardHidden) {
      this.last = performance.now()
    }
  }

  private minX(cat: CatState) {
    return WORLD.edgePadding + cat.displaySize / 2
  }

  private maxX(cat: CatState) {
    return this.viewW - WORLD.edgePadding - cat.displaySize / 2
  }

  private startLoop() {
    if (this.raf || this.hidden || this.disposed) return
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      if (!this.keyboardHidden) {
        this.update(now, dt)
        this.draw()
      } else {
        this.ctx.clearRect(0, 0, this.viewW, this.viewH)
      }
    }
    this.raf = requestAnimationFrame(tick)
  }

  private stopLoop() {
    if (!this.raf) return
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private forceRest(cat: CatState) {
    cat.behavior = 'sit'
    cat.anim = ANIM.sit
    cat.frame = 3
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    cat.yLift = 0
    cat.called = false
    cat.holdUntil = Number.POSITIVE_INFINITY
  }

  private scheduleNext(cat: CatState, holdUntil: number) {
    cat.holdUntil = holdUntil
  }

  private chooseBehavior(cat: CatState, now: number) {
    if (this.reducedMotion) {
      this.forceRest(cat)
      return
    }

    const other = this.cats.find((c) => c.id !== cat.id)
    const roll = Math.random()
    const rest = cat.restBias
    const curious = cat.curiosity

    if (other && Math.random() < 0.18 + (1 - curious) * 0.12) {
      this.beginWatch(cat, other, now)
      return
    }

    if (roll < rest * 0.55) {
      this.beginSit(cat, now, rand(2.8, 6.5))
      return
    }
    if (roll < rest * 0.78) {
      this.beginSleep(cat, now, rand(4, 9))
      return
    }
    if (roll < rest * 0.9) {
      this.beginStretch(cat, now)
      return
    }
    if (roll < rest * 0.97) {
      this.beginPaw(cat, now)
      return
    }

    const trip = this.pickDestination(cat)
    const runChance = this.phone ? 0.08 : 0.16
    if (Math.random() < curious * runChance) {
      this.beginTravel(cat, trip, 'run')
      return
    }
    if (Math.random() < curious * 0.14) {
      this.beginJump(cat, trip, now)
      return
    }
    this.beginTravel(cat, trip, 'walk')
  }

  private pickDestination(cat: CatState) {
    const min = this.minX(cat)
    const max = this.maxX(cat)
    const span = max - min
    const ratio = this.phone ? WORLD.phoneMaxTripRatio : WORLD.desktopMaxTripRatio
    const maxTrip = Math.max(48, span * ratio)
    const other = this.cats.find((c) => c.id !== cat.id)
    let next = cat.x + rand(-maxTrip, maxTrip)
    if (Math.random() < 0.22) next = pick([min + rand(0, span * 0.2), max - rand(0, span * 0.2)])
    next = clamp(next, min, max)
    if (other && Math.abs(next - other.x) < WORLD.minSeparation) {
      const away = next < other.x ? other.x - WORLD.minSeparation : other.x + WORLD.minSeparation
      next = clamp(away, min, max)
      if (Math.abs(next - other.x) < WORLD.minSeparation * 0.6) {
        next = clamp(cat.x < other.x ? min + span * 0.15 : max - span * 0.15, min, max)
      }
    }
    return next
  }

  private beginIdle(cat: CatState, now: number, seconds: number) {
    cat.behavior = 'idle'
    cat.anim = ANIM.idle
    cat.frame = 0
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    cat.yLift = 0
    cat.called = false
    this.scheduleNext(cat, now + seconds * 1000)
  }

  private beginBlink(cat: CatState, now: number) {
    cat.behavior = 'blink'
    cat.anim = ANIM.idle
    cat.frame = 1
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    this.scheduleNext(cat, now + 560)
  }

  private beginSit(cat: CatState, now: number, hold: number) {
    cat.behavior = 'sit'
    cat.anim = ANIM.sit
    cat.frame = 0
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    cat.yLift = 0
    this.scheduleNext(cat, now + hold * 1000)
  }

  private beginSleep(cat: CatState, now: number, hold: number) {
    cat.behavior = 'sleep'
    cat.anim = ANIM.sleep
    cat.frame = 0
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    cat.yLift = 0
    this.scheduleNext(cat, now + hold * 1000)
  }

  private beginStretch(cat: CatState, now: number) {
    cat.behavior = 'stretch'
    cat.anim = ANIM.stretch
    cat.frame = 0
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    this.scheduleNext(cat, now + 980)
  }

  private beginPaw(cat: CatState, now: number) {
    cat.behavior = 'paw'
    cat.anim = ANIM.paw
    cat.frame = 0
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    this.scheduleNext(cat, now + 900)
  }

  private beginWatch(cat: CatState, other: CatState, now: number) {
    cat.behavior = 'watch'
    cat.anim = ANIM.sit
    cat.frame = 3
    cat.frameT = 0
    cat.speed = 0
    cat.targetX = null
    cat.facing = other.x >= cat.x ? 1 : -1
    this.scheduleNext(cat, now + rand(1600, 3200))
  }

  private beginTravel(cat: CatState, targetX: number, mode: 'walk' | 'run') {
    if (Math.abs(targetX - cat.x) < 8) {
      this.beginIdle(cat, performance.now(), rand(1.2, 2.4))
      return
    }
    cat.behavior = mode
    cat.anim = mode === 'run' ? ANIM.run : ANIM.walk
    cat.frame = 0
    cat.frameT = 0
    cat.distance = 0
    cat.targetX = targetX
    cat.facing = targetX >= cat.x ? 1 : -1
    cat.speed = mode === 'run' ? cat.runSpeed : cat.walkSpeed
    cat.yLift = 0
    cat.holdUntil = Number.POSITIVE_INFINITY
  }

  private beginJump(cat: CatState, targetX: number, now: number) {
    const dir = targetX >= cat.x ? 1 : -1
    const landing = clamp(cat.x + dir * rand(42, 78), this.minX(cat), this.maxX(cat))
    cat.behavior = 'jump'
    cat.anim = ANIM.jump
    cat.frame = 0
    cat.frameT = 0
    cat.targetX = landing
    cat.facing = dir
    cat.speed = 0
    cat.yLift = 0
    cat.holdUntil = now + 780
  }

  private callNearest(clientX: number) {
    if (!this.cats.length || this.reducedMotion || this.keyboardHidden) return
    let nearest = this.cats[0]!
    let best = Math.abs(nearest.x - clientX)
    for (const cat of this.cats.slice(1)) {
      const d = Math.abs(cat.x - clientX)
      if (d < best) {
        best = d
        nearest = cat
      }
    }
    const target = clamp(clientX, this.minX(nearest), this.maxX(nearest))
    nearest.called = true
    if (nearest.behavior === 'sleep' || nearest.behavior === 'sit') {
      nearest.behavior = 'idle'
      nearest.anim = ANIM.idle
      nearest.frame = 0
    }
    this.beginTravel(nearest, target, Math.abs(target - nearest.x) > 160 ? 'run' : 'walk')
  }

  private update(now: number, dt: number) {
    for (const cat of this.cats) {
      this.updateCat(cat, now, dt)
    }
    // stable painter's algorithm: lower yLift first, then x, then z
    this.cats.sort((a, b) => a.yLift - b.yLift || a.x - b.x || a.z - b.z)
  }

  private updateCat(cat: CatState, now: number, dt: number) {
    if (cat.behavior === 'walk' || cat.behavior === 'run') {
      this.advanceTravel(cat, dt)
      return
    }

    if (cat.behavior === 'jump') {
      this.advanceJump(cat, now, dt)
      return
    }

    this.advanceFrames(cat, now, dt)

    if (now < cat.holdUntil) return

    if (cat.behavior === 'idle' && Math.random() < 0.35) {
      this.beginBlink(cat, now)
      return
    }
    if (cat.behavior === 'blink') {
      this.beginIdle(cat, now, rand(0.8, 1.8))
      return
    }
    if (cat.behavior === 'sit' && cat.frame < 3) return
    if (cat.behavior === 'stretch' || cat.behavior === 'paw') {
      this.beginIdle(cat, now, rand(0.9, 1.8))
      return
    }
    if (cat.behavior === 'watch') {
      this.beginIdle(cat, now, rand(0.6, 1.4))
      return
    }
    this.chooseBehavior(cat, now)
  }

  private advanceFrames(cat: CatState, now: number, dt: number) {
    const ms = FRAME_MS[cat.behavior]
    if (ms <= 0) return
    cat.frameT += dt * 1000
    while (cat.frameT >= ms) {
      cat.frameT -= ms
      if (cat.behavior === 'sit') {
        cat.frame = Math.min(3, cat.frame + 1)
      } else if (cat.behavior === 'sleep') {
        cat.frame = (cat.frame + 1) % 4
      } else if (cat.behavior === 'blink') {
        cat.frame = Math.min(3, cat.frame + 1)
      } else if (cat.behavior === 'stretch' || cat.behavior === 'paw') {
        cat.frame = Math.min(3, cat.frame + 1)
      } else if (cat.behavior === 'idle' || cat.behavior === 'watch') {
        cat.frame = 0
      } else {
        cat.frame = (cat.frame + 1) % 4
      }
    }
    void now
  }

  private advanceTravel(cat: CatState, dt: number) {
    if (cat.targetX == null) return
    const dir = cat.targetX >= cat.x ? 1 : -1
    cat.facing = dir
    const step = cat.speed * dt
    const remaining = Math.abs(cat.targetX - cat.x)
    if (step >= remaining) {
      cat.x = cat.targetX
      cat.targetX = null
      cat.speed = 0
      cat.distance = 0
      if (cat.called) {
        cat.called = false
        this.beginSit(cat, performance.now(), rand(1.6, 3.2))
      } else if (Math.random() < 0.45) {
        this.beginSit(cat, performance.now(), rand(1.8, 4))
      } else {
        this.beginIdle(cat, performance.now(), rand(0.8, 2))
      }
      return
    }

    // Ease near the destination.
    const ease = remaining < 36 ? 0.55 + remaining / 80 : 1
    cat.x += dir * step * ease
    cat.x = clamp(cat.x, this.minX(cat), this.maxX(cat))
    cat.distance += step * ease
    const stride = Math.max(10, cat.stridePx * (cat.behavior === 'run' ? 0.85 : 1))
    cat.frame = Math.floor(cat.distance / stride) % 4
    cat.anim = cat.behavior === 'run' ? ANIM.run : ANIM.walk
  }

  private advanceJump(cat: CatState, now: number, dt: number) {
    const start = cat.holdUntil - 780
    const t = clamp((now - start) / 780, 0, 1)
    if (t < 0.18) cat.frame = 0
    else if (t < 0.45) cat.frame = 1
    else if (t < 0.75) cat.frame = 2
    else cat.frame = 3

    if (cat.targetX != null) {
      const dir = cat.targetX >= cat.x ? 1 : -1
      cat.facing = dir
      const remaining = Math.abs(cat.targetX - cat.x)
      const step = Math.min(remaining, 70 * dt)
      cat.x += dir * step
    }

    const arc = Math.sin(Math.PI * t)
    cat.yLift = arc * (this.phone ? 18 : 26)

    if (t >= 1) {
      cat.yLift = 0
      cat.targetX = null
      this.beginIdle(cat, now, rand(0.7, 1.5))
    }
  }

  private draw() {
    const { ctx, viewW, viewH } = this
    ctx.clearRect(0, 0, viewW, viewH)
    for (const cat of this.cats) this.drawCat(cat)
  }

  private drawCat(cat: CatState) {
    const size = cat.displaySize
    const sx = cat.frame * SPRITE.frame
    const sy = cat.anim * SPRITE.frame
    const dx = cat.x - size / 2
    const dy = this.floorY - size - cat.yLift

    this.ctx.save()
    if (cat.facing < 0) {
      this.ctx.translate(cat.x, 0)
      this.ctx.scale(-1, 1)
      this.ctx.translate(-cat.x, 0)
    }
    this.ctx.drawImage(
      cat.sheet,
      sx,
      sy,
      SPRITE.frame,
      SPRITE.frame,
      dx,
      dy,
      size,
      size,
    )
    this.ctx.restore()
  }
}
