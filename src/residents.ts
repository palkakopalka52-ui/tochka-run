import { box, oval } from './pixel.ts'

type C = CanvasRenderingContext2D
const ink = '#342d42'
const skin = '#ffbd79'
const white = '#fffcde'
const shirts = ['#fa492b', '#2273c8', '#a85acb', '#ffca21', '#099c94']

function head(c: C, x: number, y: number, shirt: string, helmet: boolean) {
  box(c, x - 2, y - 2, 5, 5, ink)
  box(c, x - 1, y, 4, 3, skin)
  box(c, x + 1, y, 1, 1, ink)
  if (helmet) {
    box(c, x - 2, y - 3, 5, 2, white)
    box(c, x - 1, y - 3, 2, 1, shirt)
  } else {
    box(c, x - 2, y - 3, 4, 2, shirt)
    box(c, x - 2, y - 2, 6, 1, shirt)
  }
}

export function pedestrian(c: C, x: number, y: number, direction: number, step: number, style: number) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  c.scale(direction, 1)
  const stride = Math.round(Math.sin(step) * 2)
  const bob = Math.abs(stride) === 2 ? 0 : -1
  const shirt = shirts[style % shirts.length]
  oval(c, 0, 0, 4, 1, '#67464b55')
  for (const leg of [-1, 1]) {
    const foot = leg * stride
    box(c, Math.round(foot * 0.5) - 1, -4 + bob, 2, 3, ink)
    box(c, foot - 1, -2, 2, 2, ink)
    box(c, foot - 1, -1, 3, 1, white)
  }
  box(c, -2, -8 + bob, 4, 5, ink)
  box(c, -2, -8 + bob, 4, 4, shirt)
  box(c, -1, -8 + bob, 2, 1, white)
  box(c, -1 - Math.round(stride / 2), -7 + bob, 2, 2, shirt)
  box(c, -1 - stride, -6 + bob, 2, 2, skin)
  head(c, 0, -10 + bob, shirt, false)
  c.restore()
}

export function cyclist(c: C, x: number, y: number, direction: number, step: number, style: number) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  c.scale(direction, 1)
  oval(c, 0, 0, 8, 1, '#67464b70')
  const shirt = shirts[style % shirts.length]
  const pedal = Math.round(Math.sin(step) * 1.5)
  for (const x of [-5, 5]) {
    oval(c, x, -3, 3, 3, ink)
    oval(c, x, -3, 2, 2, '#efe3c6')
    box(c, x + Math.round(Math.cos(step) * 2), -3 + pedal, 1, 1, '#88625b')
  }
  box(c, -5, -4, 6, 2, '#1c8394')
  for (let i = 0; i < 4; i++) {
    box(c, -5 + i, -4 - i, 2, 2, '#17576b')
    box(c, i, -4 - i, 2, 2, '#17576b')
    box(c, 4 - Math.floor(i / 2), -4 - i, 2, 2, ink)
  }
  box(c, -3, -7, 7, 1, ink)
  box(c, -3, -8, 3, 2, ink)
  box(c, -1, -8, 2, 4, ink)
  box(c, 0, -5 + pedal, 2, 2, white)
  box(c, -3, -10, 4, 3, shirt)
  box(c, -1, -12, 4, 3, shirt)
  box(c, 2, -10, 2, 2, skin)
  box(c, 3, -9, 3, 1, ink)
  head(c, 1, -14, shirt, true)
  c.restore()
}
