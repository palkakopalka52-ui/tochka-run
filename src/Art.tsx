import { useLayoutEffect, useRef } from 'react'
import { houseNames } from '../shared.ts'
import type { House } from '../shared.ts'

import { box, oval, random } from './pixel.ts'
import { landmark } from './landmarks.ts'
import { pedestrian, cyclist } from './residents.ts'

type C = CanvasRenderingContext2D
function sprite(c: C, rows: string[], colors: Record<string, string>) {
  rows.forEach((s, y) =>
    [...s].forEach((ch, x) => {
      if (colors[ch]) box(c, x, y, 1, 1, colors[ch])
    }),
  )
}
export function tree(c: C, x: number, y: number, s: number, pine = false) {
  const r = random(71 + x + y * 510)
  const wood = '#65402c'
  box(c, x - 1, y - s, 3, s + 1, wood)
  box(c, x - 1, y - 5, 1, 5, '#aa6531')
  if (pine) {
    for (let i = 0; i < 3; i++) {
      const h = Math.round(s * (0.75 - i * 0.1))
      for (let j = 0; j < h; j++) {
        const w = Math.floor(j * 0.62)
        box(c, x - w, y - h - 2 - j * 0 - i * Math.floor(s * 0.38) + j, w * 2 + 1, 1, '#15604a')
        if (j < h - 2)
          box(
            c,
            x - w,
            y - h - 2 - i * Math.floor(s * 0.38) + j,
            w + 1,
            1,
            i === 2 ? '#76c33a' : '#3aa34b',
          )
      }
    }
    return
  }
  const light = '#9bdd38',
    mid = '#63bc39',
    dark = '#2a8b48'
  for (const [a, b, k] of [
    [-0.36, 0, 0.51],
    [0.38, 0, 0.53],
    [0, -0.46, 0.63],
    [0, 0.16, 0.5],
  ]) {
    const cx = Math.round(x + a * s),
      cy = Math.round(y - s + b * s),
      w = Math.ceil(k * s)
    oval(c, cx, cy, w, w, dark)
    oval(c, cx - 1, cy - 2, w - 1, w - 1, mid)
    oval(c, cx - w * 0.25, cy - w * 0.5, Math.max(1, w - 2), Math.max(w - 3, 1), light)
  }
  for (let i = 0; i < s * 2; i++)
    box(c, x + (r() - 0.5) * s * 1.4, y - s * 1.55 + r() * s, 2, 1, r() > 0.5 ? '#b9e949' : '#48a039')
}
function mountain(c: C, x: number, y: number, h: number) {
  for (let i = 0; i < h; i++) {
    const w = Math.floor(i * 0.78)
    box(c, x - w, y + i, 2 * w + 2, 1, '#355678')
    box(c, x - w, y + i, w + 1, 1, '#7990a1')
    if (i > 2) box(c, x - w + 1, y + i, Math.floor(w * 0.4), 1, '#a1bcc2')
    if (i < h * 0.35 || (i < h * 0.5 && i % 3 === 0)) {
      box(c, x - w, y + i, w + 1, 1, '#fff')
      box(c, x + 1, y + i, w + 1, 1, '#c7eaf3')
    }
  }
}
function icon(c: C, k: number) {
  for (let i = -4; i <= 4; i++) {
    let w = 15 - Math.abs(i) * 2
    box(c, 16 - w, 24 + i, w * 2, 4, '#714732')
    box(c, 16 - w, 23 + i, w * 2, 3, '#b57644')
  }
  oval(c, 16, 24, 15, 5, '#448849')
  oval(c, 16, 23, 15, 5, '#91cf41')
  if (k === 0) {
    tree(c, 22, 23, 8, true)
    tree(c, 12, 24, 10)
    box(c, 5, 24, 2, 1, '#fff283')
    box(c, 20, 25, 2, 1, '#fff')
  } else if (k === 1) {
    mountain(c, 12, 7, 15)
    mountain(c, 21, 11, 12)
    tree(c, 8, 24, 6, true)
    tree(c, 25, 25, 8, true)
    tree(c, 19, 25, 5, true)
  } else if (k === 2) {
    mountain(c, 22, 11, 12)
    mountain(c, 14, 7, 17)
    box(c, 14, 0, 1, 8, '#623b35')
    box(c, 15, 0, 7, 4, '#f94318')
    box(c, 19, 1, 4, 2, '#ff6c14')
    tree(c, 5, 24, 5, true)
  } else {
    for (const [x, h, col] of [
      [4, 11, '#7463bd'],
      [10, 18, '#555496'],
      [17, 22, '#4e4c87'],
      [22, 14, '#8975d1'],
      [14, 10, '#b569bb'],
    ] as const) {
      box(c, x, 24 - h, 7, h, col)
      box(c, x + 1, 24 - h, 3, h, '#afa1ed')
      box(c, x, 24 - h, 7, 1, '#e2cbff')
      for (let j = 0; j < h - 3; j += 4) box(c, x + 2, 26 - h + j, 2, 2, j % 8 ? '#fbda78' : '#504c96')
    }
    tree(c, 5, 25, 4, true)
    tree(c, 26, 25, 4, true)
  }
}
const ink = '#40303a'
const colors = [
  ['#ed5323', '#aa2e23', '#ff9b37', '#ffe7a3'],
  ['#2687b4', '#1d4e7a', '#63c7d6', '#f4e3ba'],
  ['#cc4934', '#862f31', '#ff8956', '#ffce74'],
  ['#b0402d', '#74322e', '#ee7246', '#fff4cf'],
  ['#306f58', '#235246', '#84c644', '#ebb36e'],
  ['#89419e', '#562855', '#ce82db', '#f2d5a5'],
  ['#ee5541', '#af352f', '#ffca45', '#fff3dc'],
  ['#374b71', '#272e52', '#6193c5', '#d29866'],
  ['#279c8d', '#1b6557', '#9ee469', '#ffde97'],
  ['#5769c6', '#35336a', '#88b7f9', '#e4dfcd'],
]
export function house(c: C, x: number, y: number, k: number, rotor = true) {
  if (k >= colors.length) return landmark(c, x, y, k)
  const [roof, shade, trim, wall] = colors[k]
  const tall = [2, 3, 6, 7, 9].includes(k),
    h = tall ? 23 : 15
  const w = k === 6 ? 12 : k === 3 ? 17 : 25
  const left = x - Math.floor(w / 2),
    top = y - h
  const b = (a: number, d: number, f: number, g: number, color: string) => box(c, a, d, f, g, color)
  oval(c, x, y, Math.round(w * 0.73), 2, '#579542')
  b(left - 1, top, w + 2, h + 1, ink)
  b(left, top, w, h - 1, wall)
  b(left + w - 6, top, 6, h - 1, '#d58a55')
  b(left, top, w, 2, '#b16b43')
  if ([0, 4, 8].includes(k)) for (let j = 4; j < h; j += 3) b(left, top + j, w - 6, 1, '#edb468')
  if (k === 6) for (let j = 2; j < h; j += 7) b(left, top + j, w, 3, roof)
  const window = (a: number, d: number) => {
    b(a - 1, d - 1, 6, 7, '#87432e')
    b(a, d, 4, 5, '#26607a')
    b(a, d, 3, 2, '#66c6e0')
    b(a + 2, d, 1, 5, '#ffedb5')
    b(a, d + 2, 4, 1, '#fff3c9')
    b(a - 1, d + 5, 6, 1, shade)
  }
  if (w > 18) {
    window(left + 2, y - 10)
    window(left + w - 6, y - 10)
    if (tall) {
      window(left + 2, top + 4)
      window(left + w - 6, top + 4)
      window(x - 2, top + 4)
    }
  }
  b(x - 3, y - 9, 6, 9, ink)
  b(x - 2, y - 8, 4, 8, '#915133')
  b(x - 2, y - 8, 1, 8, '#cc7b3a')
  b(x + 1, y - 5, 1, 1, '#ffe27c')
  b(x - 4, y - 1, 8, 2, '#bfaa81')
  b(x - 4, y - 1, 8, 1, '#fff3c2')
  if (k !== 3 && k !== 6 && k !== 9) {
    b(left + w - 7, top - 12, 4, 10, ink)
    b(left + w - 6, top - 11, 2, 7, '#a85236')
    b(left + w - 8, top - 12, 6, 2, '#f7914c')
  }
  const rh = k === 4 ? 15 : k === 6 ? 6 : 10
  for (let j = 0; j < rh; j++) {
    const a = Math.round((rh - j - 1) * (k === 4 ? 0.68 : 1))
    b(left - 3 + a, top - rh + j, w + 6 - a * 2, 1, ink)
    b(left - 2 + a, top - rh + j, w + 4 - a * 2, 1, j === 0 ? trim : j % 3 === 2 ? shade : roof)
    b(left - 2 + a, top - rh + j, 2, 1, trim)
    if (j > 2) b(left + w - 4 - a, top - rh + j, 5, 1, shade)
  }
  b(left - 3, top, w + 6, 2, ink)
  b(left - 2, top, w + 4, 1, shade)
  if (k === 0 || k === 1 || k === 5 || k === 8) {
    const dx = x + (k === 1 ? 4 : -3)
    for (let i = 0; i < 9; i++) {
      const w = Math.floor(i * 0.8)
      b(dx - w - 1, top - 8 + i, 2 * w + 3, 1, ink)
      b(dx - w, top - 8 + i, 2 * w + 1, 1, wall)
    }
    b(dx - 2, top - 4, 5, 5, shade)
    b(dx - 1, top - 3, 3, 3, '#7bd4ed')
  }
  if (k === 3 && rotor) {
    for (let i = -12; i <= 12; i++) {
      b(x + i, top + i, 2, 2, ink)
      b(x + i, top - i, 2, 2, ink)
      if (Math.abs(i) > 4) {
        b(x + i - 1, top + i, 3, 1, '#ffecb8')
        b(x + i - 1, top - i, 3, 1, '#ffecb8')
      }
    }
    oval(c, x, top, 2, 2, shade)
  }
  if (k === 6) {
    b(left - 1, top - 3, w + 2, 6, ink)
    b(left, top - 2, w, 4, '#ffe573')
    b(x - 1, top - 2, 2, 4, ink)
  }
  if (k === 9) {
    for (const a of [left - 2, left + w - 5]) {
      b(a, top - 8, 7, 15, '#aeafb0')
      for (let i = 0; i < 3; i++) b(a + 3 * i, top - 10, 2, 3, '#727a94')
      b(a + 3, top - 4, 1, 6, ink)
    }
  }
  if (k === 8) {
    b(left - 3, y - 4, w + 6, 2, roof)
    for (let i = 0; i < 7; i++) b(left - 3 + i * 5, y - 6, 1, 5, shade)
  }
  if (k === 5) b(x - 6, y - 11, 12, 2, roof)
}
function scene(c: C, homes: House[]) {
  const r = random(78061)
  const w = 400,
    h = 104
  const f = (x: number, y: number, a: number, d: number, col: string) => box(c, x, y, a, d, col)
  for (let y = 0; y < 75; y += 3) f(0, y, w, 3, 'hsl(198 94% ' + (76 + y * 0.28) + '%)')
  function cloud(x: number, y: number, s: number) {
    for (let i = 0; i < 6; i++) {
      const cx = x + Math.floor(i * s * 0.8),
        cy = y - Math.floor(r() * s * 0.7)
      oval(c, cx, cy, s, Math.floor(s * 0.64), '#fffdf2')
    }
    f(x - s - 5, y, s * 6 + 8, 3, '#fffdf2')
    f(x - s, y + 3, s * 6, 2, '#d6f1ff')
  }
  oval(c, 322, 24, 15, 15, '#fff4ab')
  oval(c, 322, 24, 12, 12, '#fffbd9')
  cloud(10, 21, 8)
  cloud(99, 17, 6)
  cloud(175, 30, 7)
  cloud(238, 14, 5)
  cloud(330, 27, 6)
  cloud(393, 10, 8)
  for (let x = 0; x < w; x++) {
    const y = 49 + Math.round(Math.sin(x * 0.068) * 4 + Math.sin(x * 0.15) * 2 + r() * 2)
    f(x, y, 1, 28, '#96cbe0')
  }
  for (let x = 12; x < w; x += 5 + Math.floor(r() * 7)) {
    const a = 4 + Math.floor(r() * 10),
      b = 8 + Math.floor(r() * 16) + Math.floor(Math.sin(x * 0.042) * 9)
    const y = 62 - b
    f(x, y, a, b, '#7ab4d6')
    f(x + 2, y - 2, a - 4, 2, '#7ab4d6')
    f(x, y, 2, b, '#c0e0e8')
    for (let j = 2; j < b - 2; j += 3) f(x + 3, y + j, Math.max(a - 5, 1), 1, '#9bcee5')
  }
  for (let x = 0; x < w; x += 4) oval(c, x, 63, 8, Math.floor(r() * 7 + 7), '#489994')
  f(0, 63, w, h - 63, '#7dbb47')
  for (let x = 0; x < w; x += 5) oval(c, x, 70, 7, Math.floor(r() * 8 + 6), '#51a04a')
  f(0, 72, w, h - 72, '#a7d851')
  for (let i = 0; i < 900; i++)
    f(r() * w, 72 + r() * (h - 72), 1 + r() * 3, 1, r() > 0.5 ? '#8fca46' : '#bce55c')
  for (let x = 0; x < w; x += 14)
    tree(c, x, 74 + Math.round(r() * 5), 8 + Math.floor(r() * 10), r() > 0.5)
  for (let y = 0; y < 17; y++) {
    const x = Math.sin(y * 0.19) * 14
    f(140 - x, 87 + y, 265, 14, '#edb75d')
    f(135 - x, 88 + y, 280, 8, '#ffdc87')
  }
  for (let i = 0; i < 100; i++) f(140 + r() * 260, 89 + 5 * r(), 2 + r() * 2, 1, '#ecc078')
  for (let x = 157; x < 395; x += 5) {
    f(x, 77, 2, 7, '#ae6a3d')
    f(x, 77, 1, 6, '#ffe9b9')
  }
  f(156, 79, 244, 1, '#fef4bd')
  f(156, 82, 244, 1, '#e7bb72')
  for (let i = 0; i < 3; i++) {
    const x = [213, 276, 336][i]
    if (homes[i]) {
      f(x - 4, 82, 8, 8, '#ffdc87')
      c.save()
      c.translate(x, 84)
      c.scale(1.5, 1.5)
      house(c, 0, 0, homes[i].kind)
      c.restore()
    }
  }
  for (const x of [182, 241, 248, 303, 365, 376, 392])
    tree(c, x, 85, x === 392 ? 26 : 14 + (x % 5), x % 2 === 0)
  f(0, 97, w, 7, '#8ece3e')
  for (let x = 122; x < w; x += 4) {
    const y = Math.floor(99 + r() * 4)
    oval(c, x, y, 4, 2 + Math.floor(r() * 4), '#69b637')
    if (r() > 0.44) f(x, y - 2, 2, 2, r() > 0.5 ? '#ffeb5d' : '#fffbe6')
  }
  tree(c, 390, 103, 19)
  tree(c, 153, 100, 15, true)
  for (let i = 0; i < 38; i++) {
    const x = r() * w,
      y = 73 + r() * (h - 74)
    if (y < 85 && r() > 0.7) f(x, y, 2, 2, r() > 0.5 ? '#fff5b0' : '#ffaf31')
  }
  cyclist(c, 261, 95, 1, 0.6, 0)
  pedestrian(c, 312, 93, -1, 1.5, 1)
  pedestrian(c, 323, 94, -1, 4, 3)
}

function postcard(c: C, k: number) {
  const rng = random(1024)
  for (let y = 0; y < 60; y += 3) box(c, 0, y, 140, 3, 'hsl(199 95% ' + (70 + y * 0.43) + '%)')
  for (const [x, y] of [
    [15, 21],
    [114, 12],
    [44, 6],
    [91, 35],
  ]) {
    oval(c, x, y, 14, 2, '#fffdf4')
    oval(c, x - 4, y - 2, 5, 4, '#fffdf4')
    oval(c, x + 3, y - 1, 4, 3, '#fffdf4')
  }
  for (let x = 0; x < 140; x += 4) {
    const h = Math.floor(rng() * 12) + 7
    box(c, x, 64 - h, 5, h, '#8dc1d8')
    box(c, x + 1, 65 - h, 1, h - 2, '#b3dfea')
  }
  box(c, 0, 60, 140, 28, '#a8dc56')
  for (let x = 0; x < 140; x += 6) tree(c, x, 61, Math.floor(rng() * 8) + 8, true)
  for (let j = 0; j < 20; j++) {
    box(c, 65 - Math.floor(j / 2), 68 + j, 11 + j, 1, '#e1ac67')
    box(c, 66 - Math.floor(j / 2), 68 + j, 9 + j, 1, '#ffe19d')
  }
  for (let i = 0; i < 190; i++) {
    const x = Math.floor(rng() * 140),
      y = Math.floor(rng() * 25) + 63
    if (Math.abs(x - 70) < 15) continue
    box(c, x, y, 2, 1, i % 3 ? '#8dc649' : '#c8e66c')
    if (i % 11 === 0) {
      box(c, x, y - 1, 1, 2, '#389951')
      box(c, x - 1, y - 2, 3, 1, i % 2 ? '#f47768' : '#fffdce')
    }
  }
  for (const [x, y, s] of [
    [20, 70, 19],
    [38, 66, 12],
    [119, 68, 17],
    [105, 70, 11],
    [4, 84, 21],
    [134, 85, 22],
  ])
    tree(c, x, y, s, x % 2 === 1)
  c.save()
  c.translate(70, 71)
  c.scale(1.5, 1.5)
  house(c, 0, 0, k)
  c.restore()
  pedestrian(c, 79, 84, 1, 1.2, 0)
}

function runner(c: C) {
  sprite(
    c,
    [
      '..........kkkkkk......',
      '.........krrrrrrk.....',
      '........kroooorrrk....',
      '........koooorrrrrrk..',
      '........kbbfffffk.....',
      '........kbftfffkfk....',
      '........kbfffffkfk....',
      '.........ktfffffk.....',
      '......kkkkkttffk......',
      '.....krrrorokk...kk...',
      '....krrkrrrorok.kffk..',
      '...kftkkoorrrroktffk..',
      '...kffkrooorrkorkkk...',
      '....kkkroooorkkk......',
      '......krrrrrk.........',
      '......knnnnnnkk.......',
      '..kk.knnnkknnnnk......',
      '.kookknnkk.knttk......',
      '.krrkttk....kffk......',
      'krrrkfk......kffkk....',
      'kwwkkk.......krrorkk..',
      '.kk..........krrrrrk..',
      '.............kwwwwwk..',
      '..............kkkkk...',
    ],
    {
      k: '#252033',
      r: '#ed3c13',
      o: '#ff7824',
      b: '#5f392c',
      t: '#d98450',
      f: '#ffca8c',
      w: '#ffffff',
      n: '#393a54',
    },
  )
}
function avatar(c: C) {
  sprite(
    c,
    [
      '.....ddddddd....',
      '....dbaabbabd...',
      '...dbaaaabbbbd..',
      '..dbbbaababbabd.',
      '..dbbbbbbbbbbbd.',
      '..dbbddffddbbbd.',
      '..dbfffffffdbbd.',
      '..dbffkfffkffdd.',
      '..dffwkffwkfffd.',
      '...dftffffftfd..',
      '....dffkkfffd...',
      '.....dtffftd....',
      '....rroddorr....',
      '..rrorroorrorr..',
      '.rroorroorroorr.',
      'rrooorroorrooorr',
    ],
    {
      d: '#33273a',
      b: '#613827',
      a: '#935031',
      f: '#ffcb91',
      t: '#f89d66',
      k: '#2a2230',
      w: '#fff',
      r: '#ef4419',
      o: '#ff7b32',
    },
  )
}
const noHomes: House[] = []
export function Art({
  kind = 'icon',
  index = 0,
  homes = noHomes,
}: {
  kind?: 'icon' | 'banner' | 'home' | 'avatar' | 'runner' | 'postcard'
  index?: number
  homes?: House[]
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const w =
    kind === 'postcard'
      ? 140
      : kind === 'banner'
        ? 400
        : kind === 'runner'
          ? 22
          : kind === 'avatar'
            ? 16
            : kind === 'home'
              ? 44
              : 32
  const h = kind === 'postcard' ? 88 : kind === 'banner' ? 104 : kind === 'runner' ? 24 : w
  // The postcard and banner draw houses at 1.5×. With two backing pixels per
  // world unit every source pixel occupies an exact 3×3 square, even at eaves.
  const scale = kind === 'postcard' || kind === 'banner' ? 2 : 1
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.imageSmoothingEnabled = false
    c.clearRect(0, 0, w, h)
    if (kind === 'banner') scene(c, homes)
    else if (kind === 'postcard') postcard(c, index)
    else if (kind === 'home') house(c, 22, 40, index)
    else if (kind === 'avatar') avatar(c)
    else if (kind === 'runner') runner(c)
    else icon(c, index)
  }, [kind, index, homes, w, h, scale])
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      className={'pixel ' + kind}
      width={w * scale}
      height={h * scale}
      title={kind === 'home' ? houseNames[index] : undefined}
    />
  )
}
