/** Tunable knobs for the pixel cats. Adjust sizes, speeds, and how often each cat moves. */

export type CatId = 'golden' | 'tortie'

export const PIXEL_CAT_SHEETS = {
  golden: '/cats/golden-sheet.png?v=3',
  tortie: '/cats/tortie-sheet.png?v=3',
} as const

/** Source sprite grid (both cleaned sheets are 4×8 of 160px frames). */
export const SPRITE = {
  cols: 4,
  rows: 8,
  frame: 160,
} as const

export const ANIM = {
  idle: 0,
  walk: 1,
  run: 2,
  sit: 3,
  sleep: 4,
  jump: 5,
  paw: 6,
  stretch: 7,
} as const

export type AnimRow = (typeof ANIM)[keyof typeof ANIM]

/**
 * Per-cat personality and motion.
 * - displaySize: on-screen width/height of one frame (px)
 * - walkSpeed / runSpeed: horizontal px per second
 * - stridePx: how many px of travel advance one walk/run frame
 * - restBias (0–1): higher = lounges more
 * - curiosity (0–1): higher = more walks/runs/jumps
 */
export const CAT_TUNING = {
  golden: {
    displaySize: 152,
    walkSpeed: 48,
    runSpeed: 92,
    stridePx: 18,
    restBias: 0.42,
    curiosity: 0.72,
    startXRatio: 0.22,
  },
  tortie: {
    displaySize: 152,
    walkSpeed: 40,
    runSpeed: 78,
    stridePx: 18,
    restBias: 0.68,
    curiosity: 0.38,
    startXRatio: 0.68,
  },
} as const

export const WORLD = {
  /** Floor inset from the bottom of the visible viewport. */
  floorInset: 6,
  /** Horizontal padding from the screen edges. */
  edgePadding: 10,
  /** Safe gap so cats don’t start glued together. */
  minSeparation: 72,
  /** Phone-friendly display size overrides. */
  phoneDisplaySize: 128,
  phoneWalkSpeedScale: 0.86,
  phoneMaxTripRatio: 0.42,
  desktopMaxTripRatio: 0.55,
  /** Hide cats when the visual viewport shrinks this much (keyboard). */
  keyboardShrinkPx: 120,
  /** Ignore taps that moved more than this (treat as scroll/swipe). */
  tapSlopPx: 10,
} as const
