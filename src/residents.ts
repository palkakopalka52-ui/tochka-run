import { box, oval } from './pixel.ts'

type C = CanvasRenderingContext2D
const ink = '#30293d'
const white = '#fffde4'
const outfits = [
  ['#fb4934', '#ba2f2c', '#ffbe82', '#603235'],
  ['#2188d4', '#1f519a', '#d48852', '#402436'],
  ['#ad63da', '#763e9f', '#ffd19f', '#743b23'],
  ['#ffcc2c', '#dd781f', '#aa5c3b', '#36273b'],
  ['#00a38a', '#076462', '#ffd29a', '#b54f2b'],
]

function head(c: C, x: number, y: number, style: number, helmet: boolean) {
  const [shirt, shadow, skin, hair] = outfits[style]
  oval(c, x, y, 3, 3, ink)
  box(c, x - 2, y - 2, 4, 4, hair)
  box(c, x - 1, y, 4, 3, skin)
  box(c, x + 1, y, 1, 1, ink)
  box(c, x - 2, y + 1, 1, 1, skin)
  if (helmet || style % 2 === 0) {
    box(c, x - 3, y - 2, 6, 2, shadow)
    box(c, x - 2, y - 3, 5, 2, helmet ? white : shirt)
    box(c, x - 1, y - 3, 2, 1, helmet ? shirt : white)
    if (!helmet) box(c, x + 1, y - 2, 4, 1, shirt)
  } else if (style === 1) {
    box(c, x - 3, y - 2, 2, 2, hair)
    box(c, x - 2, y - 3, 4, 2, hair)
  } else {
    oval(c, x - 3, y - 2, 2, 2, hair)
    box(c, x - 2, y - 3, 1, 1, shirt)
  }
}

function walker(c: C, style: number, t: number, running: boolean) {
  const [shirt, shade, skin] = outfits[style]
  const stride = Math.sin(t)
  const bob = Math.round(Math.abs(stride) * (running ? 1.5 : 0.9)) - 1
  oval(c, 0, 0, 4, 1, '#44334751')
  for (const leg of [-1, 1]) {
    const f = leg * stride
    const lift = Math.max(0, leg * Math.cos(t))
    const knee = Math.round(f * 1.6 + lift * (running ? 2 : 1))
    const foot = Math.round(f * (running ? 3 : 2) - lift * (running ? 1 : 0))
    const heel = Math.round(-1 - lift * (running ? 2 : 1))
    box(c, knee - 1, -5 + bob, 2, 3, ink)
    box(c, foot - 1, heel - 1, 2, 2, ink)
    box(c, foot - 1, heel, 3, 1, white)
  }
  box(c, -2, -9 + bob, 5, 5, ink)
  box(c, -2, -9 + bob, 4, 4, shirt)
  box(c, -2, -6 + bob, 4, 1, shade)
  const swing = Math.round(stride * 2)
  box(c, -1 - swing, -8 + bob, 2, 3, shade)
  box(c, -1 - swing, -6 + bob, 2, 2, skin)
  if (!running && style % 2 === 1) {
    box(c, -3, -9 + bob, 2, 4, ink)
    box(c, -3, -8 + bob, 2, 2, '#ee833a')
  }
  head(c, running ? 1 : 0, -11 + bob, style, false)
}

function bike(c: C, style: number, t: number) {
  const [shirt, shade, skin] = outfits[style]
  const pedal = Math.round(Math.sin(t) * 1.5)
  oval(c, 0, 0, 9, 1, '#44334751')
  for (const x of [-6, 6]) {
    oval(c, x, -3, 3, 3, ink)
    oval(c, x, -3, 2, 2, '#fceacf')
    box(c, x + Math.round(Math.cos(t) * 2), -3 + pedal, 1, 1, '#8489a3')
    box(c, x, -3, 1, 1, ink)
  }
  box(c, -6, -4, 7, 1, '#1d5566')
  for (let i = 0; i < 5; i++) {
    box(c, -6 + i, -4 - i, 2, 2, '#1b7189')
    box(c, i, -4 - i, 2, 2, '#1a5469')
    box(c, 5 - Math.floor(i / 2), -4 - i, 1, 2, ink)
  }
  box(c, -3, -7, 7, 1, ink)
  box(c, -4, -9, 4, 2, ink)
  box(c, -2, -8, 3, 3, '#2d334c')
  box(c, -1, -6 + pedal, 2, 2, ink)
  box(c, Math.round(Math.cos(t)), -5 + pedal, 2, 1, white)
  box(c, -3, -11, 4, 3, shade)
  box(c, -1, -13, 4, 4, shirt)
  box(c, 2, -11, 2, 2, skin)
  box(c, 3, -10, 3, 1, ink)
  box(c, -4, -9, 1, 1, '#ff4325')
  head(c, 1, -15, style, true)
}

// A small lazily filled sheet replaces dozens of tiny individual canvas calls
// per actor. Snap the art to pixels, not each person's world position.
const steps = 12,
  tile = 24
let sheet: HTMLCanvasElement | undefined
const drawn = new Set<number>()
function actor(
  c: C,
  x: number,
  y: number,
  direction: number,
  t: number,
  style: number,
  kind: number,
  slope = 0,
) {
  if (!sheet) {
    sheet = document.createElement('canvas')
    sheet.width = tile * steps
    sheet.height = tile * 3 * outfits.length
  }
  const outfit = style % outfits.length
  const pose = Math.round((t * steps) / (Math.PI * 2)) % steps
  const row = outfit + kind * outfits.length
  const key = row * steps + pose
  const sx = pose * tile,
    sy = row * tile
  if (!drawn.has(key)) {
    const ctx = sheet.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, sx + 12, sy + 20)
    const phase = (pose * 2 * Math.PI) / steps
    if (kind === 2) bike(ctx, outfit, phase)
    else walker(ctx, outfit, phase, kind === 1)
    drawn.add(key)
  }
  c.save()
  c.translate(x, y)
  if (slope) c.rotate(Math.atan(slope))
  c.scale(direction, 1)
  c.imageSmoothingEnabled = false
  c.drawImage(sheet, sx, sy, tile, tile, -12, -20, tile, tile)
  c.restore()
}

export function pedestrian(
  c: C,
  x: number,
  y: number,
  direction: number,
  step: number,
  style: number,
  running = false,
) {
  actor(c, x, y, direction, step, style, running ? 1 : 0)
}
export function cyclist(
  c: C,
  x: number,
  y: number,
  direction: number,
  step: number,
  style: number,
  slope = 0,
) {
  actor(c, x, y, direction, step, style, 2, slope)
}
