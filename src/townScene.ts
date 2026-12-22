import { house, tree } from './Art.tsx'
import { box, oval, random } from './pixel.ts'
import { pedestrian, cyclist } from './residents.ts'
import { drive } from './traffic.ts'
import { plots, openSlots } from '../town.ts'
import type { House } from '../shared.ts'

type C = CanvasRenderingContext2D
type Spot = { x: number; y: number }
type Building = House & { slot: number }
type Road = { a: Spot; b: Spot; id: string; border: boolean }

export const width = 912,
  height = 564
export const centre = { x: width / 2, y: height / 2 }
const dx = 44,
  dy = 22

export const sites = plots.map(({ col, row }) => ({
  x: centre.x + (col - row) * dx,
  y: centre.y + (col + row - 7) * dy,
}))

// A house owns a loop of streets. Two neighbours share the same street.
function corners({ x, y }: Spot, size = 1) {
  return [
    { x, y: y - dy * size },
    { x: x + dx * size, y },
    { x, y: y + dy * size },
    { x: x - dx * size, y },
  ]
}
const pointId = ({ x, y }: Spot) => y * width + x
function streets(occupied: number[]) {
  const edges = new Map<string, Road>()
  for (const id of occupied) {
    const points = corners(sites[id])
    points.forEach((a, i) => {
      const b = points[(i + 1) % 4]
      const key = [pointId(a), pointId(b)].sort().join('-')
      const existing = edges.get(key)
      if (existing) existing.border = false
      else edges.set(key, { a, b, id: key, border: true })
    })
  }
  return [...edges.values()]
}

// Follow the outside edge of each neighbourhood so cars always turn at a junction.
function circuits(edges: Road[]) {
  const routes: Spot[][] = []
  const pending = edges.filter((e) => e.border)
  while (pending.length) {
    const first = pending.pop()!
    const route = [first.a]
    let prev = first.a,
      next = first.b
    while (pointId(next) !== pointId(first.a)) {
      // At diagonal neighbours keep right, avoiding two cars crossing at a shared corner.
      const exits = pending.filter((e) => pointId(e.a) === pointId(next))
      const turn = exits.find(
        ({ b }) => (next.x - prev.x) * (b.y - next.y) > (next.y - prev.y) * (b.x - next.x),
      )
      const index = pending.indexOf(turn ?? exits[0])
      if (index < 0) break
      route.push(next)
      prev = next
      next = pending.splice(index, 1)[0].b
    }
    routes.push(route)
  }
  return routes
}

// Offset the footpath from the clockwise traffic loop at each intersection.
function pavement(loop: Spot[]) {
  return loop.map((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length]
    const after = loop[(i + 1) % loop.length]
    const u = after.y - before.y,
      v = before.x - after.x
    return {
      x: p.x + Math.sign(u) * (v === 0 ? 12 : 3),
      y: p.y + Math.sign(v) * (u === 0 ? 6 : 5),
    }
  })
}

function layer() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')!
  c.imageSmoothingEnabled = false
  return c
}

function path(c: C, points: Spot[], stroke: string, thickness = 1, dash: number[] = []) {
  c.beginPath()
  c.moveTo(points[0].x, points[0].y)
  for (const p of points.slice(1)) c.lineTo(p.x, p.y)
  c.strokeStyle = stroke
  c.lineWidth = thickness
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.setLineDash(dash)
  c.stroke()
}

function flower(c: C, x: number, y: number, col: string) {
  box(c, x, y, 1, 3, '#488443')
  box(c, x - 1, y, 3, 1, col)
  box(c, x, y - 1, 1, 3, col)
  box(c, x, y, 1, 1, '#ffb934')
}

// Round transitions where adjacent park contours meet.
function soften(values: number[]) {
  const smooth = (line: number[]) =>
    line.map((_, x) => {
      let sum = 0
      for (let i = -28; i <= 28; i++) sum += line[Math.max(0, Math.min(line.length - 1, x + i))]
      return sum / 57
    })
  return smooth(smooth(values))
}
function riverWidth(x: number) {
  return 46 + Math.round(9 * Math.sin(x / 49))
}
function level(values: number[], x: number) {
  const i = Math.floor(x)
  return values[i] + ((values[i + 1] ?? values[i]) - values[i]) * (x - i)
}

// The promenade follows the furthest developed lot. Expansions leave the river navigable.
function bank(available: number[]) {
  const edge = Array.from({ length: width }, (_, x) => {
    const d = x - centre.x
    return centre.y + 99 + 22 * Math.sin((d - 40) / 54) - 14 * Math.sin((d + 70) / 74) - d * 0.11
  })
  for (const id of available) {
    const p = sites[id]
    // Each block adds one broad arc. Nearby blocks merge into a single bend.
    for (let x = 0; x < width; x++) {
      const d = x - p.x
      edge[x] = Math.max(edge[x], p.y + 58 - d * d * 0.0016)
    }
  }
  return soften(edge)
}

// Leave space above the northernmost rooftops as neighbourhoods expand.
function trail(available: number[]) {
  const y = Array.from(
    { length: width },
    (_, x) => centre.y - 78 + 11 * Math.sin(Math.max(0, Math.abs(x - centre.x) - 17) / 36),
  )
  for (const id of available) {
    const p = sites[id]
    for (let x = 0; x < width; x++) y[x] = Math.min(y[x], p.y - 56 + (p.x - x) ** 2 * 0.0018)
  }
  return soften(y)
}

function park(c: C, available: number[], shore: number[], track: number[]) {
  const rng = random(790)
  const rand = (n: number) => Math.floor(rng() * n)
  box(c, 0, 0, width, height, '#9bce51')
  for (let i = 0; i < 1000; i++) {
    oval(
      c,
      rand(width),
      rand(height),
      4 + rand(28),
      2 + rand(10),
      ['#91c84b', '#a1d452', '#98ce4a', '#a7d657'][rand(4)],
    )
  }
  for (let i = 0; i < 12500; i++) {
    const x = rand(width),
      y = rand(height)
    box(c, x, y, 1 + rand(4), 1, rng() > 0.5 ? '#b7df57' : '#7ebd44')
    if (i % 27 === 0) flower(c, x, y, ['#fffbdd', '#ffb43c', '#ff8771'][rand(3)])
  }
  for (let x = 0; x < width; x++) {
    const y = shore[x]
    const depth = riverWidth(x)
    box(c, x, y - 3, 1, depth + 7, '#77b150')
    box(c, x, y, 1, depth, '#d89759')
    box(c, x, y + 1, 1, depth - 1, '#ffe09a')
    box(c, x, y + 6 + rand(2), 1, depth - 10, '#86e4d7')
    box(c, x, y + 9, 1, depth - 16, '#36c1c5')
    box(c, x, y + 12, 1, depth - 22, '#34abd1')
    box(c, x, y + 13 + rand(3), 1, depth - 26, '#379fca')
    if (rand(4) === 1) box(c, x, y + 2, 2, 1, '#ecc279')
    if (rand(2)) box(c, x, y + 10 + rand(depth - 20), 1 + rand(6), 1, rand(3) ? '#53bfdf' : '#8de1e0')
  }

  for (let i = 0; i < 26; i++) {
    const x = rand(width),
      y = shore[x] + 9 + rand(5)
    oval(c, x, y, 4, 2, '#36976c')
    oval(c, x - 1, y - 1, 3, 1, '#a8cd4a')
    box(c, x, y - 3, 2, 2, '#fff6ee')
  }
  const foot = shore[bridgeX] + riverWidth(bridgeX) + 2
  const trailX = (y: number) => bridgeX - 34 * (1 - Math.cos((y - foot) / 28))
  for (let y = Math.floor(foot); y < height; y++) {
    const x = trailX(y)
    box(c, x - 9, y, 19, 1, '#73a144')
    box(c, x - 8, y, 17, 1, '#cb8f48')
    box(c, x - 7, y, 15, 1, '#ffdb8d')
    if (y % 3 === 0) box(c, x - 5 + rand(8), y, 3, 1, '#eebe70')
  }
  const free = new Set(available)
  // Group trees into groves and leave a few wildflower clearings.
  const woods: Spot[] = []
  for (let y = 0; y < height + 10; y += 9)
    for (let x = 5; x < width; x += 10) {
      const u = x + rand(10) - 5,
        v = y + rand(8)
      if (v > shore[u] - 29 && v < shore[u] + 71) continue
      if (v > foot - 8 && Math.abs(u - trailX(v - 10)) < 29) continue
      if (v > track[u] - 8 && v < track[u] + 25) continue
      if (rng() > 0.48 + 0.25 * Math.sin(u / 24 + v / 61) + 0.14 * Math.sin(v / 19)) continue
      if (
        available.some((id) => {
          const p = sites[id]
          return Math.abs(u - p.x) * 0.5 + Math.abs(v - 7 - p.y) < 37
        })
      )
        continue
      woods.push({ x: u, y: v })
    }
  for (const { x, y } of woods) {
    const size = 7 + rand(10)
    oval(c, x + 3, y, size, 3, '#689c44')
    if (rand(12) === 2) {
      // Spring blossoms.
      box(c, x - 1, y - 9, 3, 10, '#834034')
      for (const [a, b] of [
        [-5, -9],
        [4, -9],
        [0, -14],
      ]) {
        oval(c, x + a, y + b, 6, 6, '#ac5160')
        oval(c, x + a, y + b - 1, 6, 5, '#ee8790')
        oval(c, x + a - 1, y + b - 3, 5, 3, '#ffc1b1')
      }
      for (let j = 0; j < 12; j++) box(c, x - 7 + rand(15), y - 17 + rand(8), 2, 1, '#ffe0ba')
    } else tree(c, x, y, size, rand(3) === 0)
  }
  for (const [id, p] of sites.entries()) {
    if (!free.has(id)) continue
    for (let i = -16; i <= 16; i++) {
      const n = (16 - Math.abs(i)) * 2
      box(c, p.x - n, p.y + i, n * 2 + 1, 1, '#b2dc5d')
    }
    for (let i = 0; i < 52; i++) {
      const v = rand(24) - 12,
        u = rand(40) - 20
      if (Math.abs(v) + Math.abs(u) * 0.5 < 14)
        box(c, p.x + u, p.y + v, 2, 1, rand(2) ? '#a6ce4b' : '#c6e873')
    }
  }
  for (const [x, y] of track.entries()) {
    box(c, x, y - 6, 1, 13, '#85aa44')
    box(c, x, y - 5, 1, 11, '#cc8e44')
    box(c, x, y - 4, 1, 9, '#ffdb8d')
    if (x % 4 === 0) box(c, x, y - 3 + rand(6), 2, 1, '#eebe70')
  }
  // Chequered finish banner and pennants at the park's running trail.
  const finish = centre.x
  for (let i = -16; i <= 16; i++) {
    const x = finish + i,
      y = track[x]
    if (Math.abs(i) < 3) {
      for (let j = 0; j < 5; j++)
        box(c, x, y - 5 + 2 * j, 1, 2, (Math.floor(i / 2) + j) % 2 ? '#fefadc' : '#403a54')
    }
    if (Math.abs(i) === 15) {
      box(c, x - 1, y - 29, 3, 23, '#503747')
      box(c, x - 1, y - 29, 1, 23, '#fff7dd')
    }
    box(c, x, y - 29, 1, 9, '#a53634')
    box(c, x, y - 29, 1, 7, '#ff592f')
    if (i === -10 || i === 10)
      for (let j = 0; j < 3; j++) {
        for (let k = 0; k < 3; k++)
          if ((j + k) % 2 === 0) box(c, x - 3 + 2 * j, y - 28 + 2 * k, 2, 2, '#fff6dc')
      }
    if (Math.abs(i) < 4) box(c, x, y - 27 + Math.floor(Math.abs(i) * 0.45), 1, 3, '#fff5b9')
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const x = finish + side * (28 + 9 * k),
        y = track[x] - 12
      box(c, x, y - 4, 1, 10, '#785442')
      for (let j = 0; j < 4; j++) box(c, x + 1, y - 4 + j, 6 - j, 1, k % 2 ? '#ff673b' : '#fed840')
    }
  }
  promenade(c, shore)
}

// Keep the full deck above both the animated water and the moving ducks.
const bridgeX = centre.x + 98
function footbridge(shore: number[]) {
  const x = bridgeX
  const y = Math.floor(shore[x]) - 5
  const length =
    Math.max(...shore.slice(x - 10, x + 11).map((v, i) => Math.ceil(v) + riverWidth(x - 10 + i))) - y + 7
  const deck = document.createElement('canvas')
  deck.width = 27
  deck.height = length + 18
  const c = deck.getContext('2d')!
  c.translate(12, 9)
  box(c, -6, 6, 20, length - 6, '#14446655')
  box(c, -9, 0, 19, length, '#653e37')
  for (let j = 0; j < length - 1; j += 3) {
    box(c, -8, j, 17, 2, j % 2 ? '#e69a54' : '#f6b263')
    box(c, -8, j, 17, 1, '#ffde91')
    box(c, (j % 7) - 5, j, 4, 1, '#ffefb8')
    for (const edge of [-6, 6]) box(c, edge, j + 1, 1, 1, '#905539')
  }
  for (const u of [-9, 8]) {
    box(c, u, -4, 2, length, '#6d4031')
    box(c, u, -4, 1, length, '#ffd77e')
    for (let i = 0; i < 5; i++) {
      const v = Math.floor((i * (length - 2)) / 4)
      box(c, u - 1, v - 7, 4, 9, '#69423c')
      box(c, u, v - 6, 2, 7, '#ad6237')
      box(c, u - 1, v - 8, 4, 2, '#633b36')
      box(c, u, v - 8, 2, 2, '#ffd795')
    }
  }
  return (ctx: C) => ctx.drawImage(deck, x - 12, y - 9)
}

// Two-way cycle track and footpath follow the same bank as the river.
function promenade(c: C, shore: number[]) {
  for (const [x, y] of shore.entries()) {
    box(c, x, y - 27, 1, 25, '#598f49')
    box(c, x, y - 26, 1, 23, '#fff5ce')
    box(c, x, y - 25, 1, 12, '#dc664a')
    box(c, x, y - 24, 1, 10, '#ee7954')
    if (x % 9 < 5) box(c, x, y - 20, 1, 1, '#ffeaca')
    box(c, x, y - 11, 1, 8, '#e5af78')
    box(c, x, y - 10, 1, 6, '#ffd991')
    if (x % 5 === 0) box(c, x, y - 9, 1, 4, '#f4c37e')
  }
  for (let x = 14; x < width - 14; x += 78) {
    for (const direction of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const u = x - direction * i
        const y = shore[u] - 19 + 3 * direction
        box(c, u, y - i, 1, 1, '#fff6dc')
        box(c, u, y + i, 1, 1, '#fff6dc')
      }
    }
    const y = shore[x] - 27
    // Alternate benches and blue cycle signs.
    if (x % 156 === 14) {
      for (const u of [-5, 4]) box(c, x + u, y - 6, 2, 7, '#523d43')
      for (const v of [-6, -3]) {
        box(c, x - 7, y + v, 14, 3, '#9b4c35')
        box(c, x - 7, y + v, 14, 1, '#ffb45c')
      }
    } else {
      box(c, x - 1, y - 12, 2, 13, '#45495d')
      oval(c, x, y - 14, 7, 7, '#fff9de')
      oval(c, x, y - 14, 6, 6, '#1679b1')
      for (const u of [-3, 3]) {
        oval(c, x + u, y - 13, 2, 2, '#fff')
        oval(c, x + u, y - 13, 1, 1, '#1679b1')
      }
      box(c, x - 3, y - 17, 6, 1, '#fff')
      for (let i = 0; i < 4; i++) box(c, x - 1 + Math.floor(i / 2), y - 17 + i, 1, 1, '#fff')
    }
  }
}

function alongBank(c: C, shore: number[], t: number) {
  for (const direction of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const shift = (i * width) / 3 + (direction === 1 ? 83 : 240)
      const x = (shift + ((t * 23 * direction) % width) + width) % width
      const incline = (level(shore, Math.min(width - 1, x + 5)) - level(shore, Math.max(0, x - 5))) / 10
      cyclist(
        c,
        x,
        level(shore, x) - 19 + 3 * direction,
        direction,
        t * 8 + i,
        i + (direction === 1 ? 0 : 2),
        incline,
      )
    }
  }
  for (let i = 0; i < 10; i++) {
    const direction = i % 2 ? 1 : -1
    const x = ((i * width) / 10 + ((direction * t * 9) % width) + width) % width
    pedestrian(c, x, level(shore, x) - 7 + direction * 2, direction, t * 6 + i, i)
  }
}

// Round the corners of street blocks without rounding through T-junctions.
function roadLayer(all: Road[], old: Set<string>) {
  const nodes = new Map<number, Spot[]>()
  function link(a: Spot, b: Spot) {
    const key = pointId(a)
    if (!nodes.has(key)) nodes.set(key, [])
    nodes.get(key)!.push(b)
  }
  for (const { a, b } of all) {
    link(a, b)
    link(b, a)
  }
  const trim = (a: Spot, b: Spot) =>
    nodes.get(pointId(a))!.length === 2 ? { x: a.x + 0.2 * (b.x - a.x), y: a.y + 0.2 * (b.y - a.y) } : a
  const edges = all.map(({ a, b, id }) => {
    const exits = nodes.get(pointId(b))!
    const next = exits.find((p) => pointId(p) !== pointId(a))
    return {
      start: trim(a, b),
      end: trim(b, a),
      prior: old.has(id),
      b,
      bend: exits.length === 2 && next ? trim(b, next) : null,
    }
  })
  return (c: C, growth: number) => {
    const line = new Path2D()
    for (const { start, end, prior, b, bend } of edges) {
      const t = prior ? 1 : growth
      if (!t) continue
      line.moveTo(start.x, start.y)
      line.lineTo(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t)
      if (bend && t === 1) line.quadraticCurveTo(b.x, b.y, bend.x, bend.y)
    }
    c.lineJoin = 'round'
    c.lineCap = 'round'
    for (const [size, color] of [
      [14, '#73a144'],
      [12, '#ba854d'],
      [11, '#ffdfa0'],
      [9, '#5b5864'],
      [7, '#837f8c'],
      [0.8, '#fff2c2'],
    ] as const) {
      c.strokeStyle = color
      c.lineWidth = size
      c.setLineDash(size < 1 ? [3, 4] : [])
      c.stroke(line)
    }
  }
}

function garden(c: C, h: Building, selected: boolean) {
  const p = sites[h.slot],
    { x, y } = p
  if (selected) {
    const border = corners(p, 0.6)
    path(c, [...border, border[0]], '#fffcd2', 4)
    path(c, [...border, border[0]], '#ff6913', 2.4)
  }
  path(
    c,
    [
      { x, y: y + 3 },
      { x: x + 2, y: y + 11 },
      { x: x + 13, y: y + 16 },
    ],
    '#edb372',
    6,
  )
  path(
    c,
    [
      { x, y: y + 3 },
      { x: x + 2, y: y + 11 },
      { x: x + 13, y: y + 16 },
    ],
    '#ffe7ae',
    4,
  )
  for (let i = 0; i < 5; i++) {
    const u = x + 26 - i * 4,
      v = y - 4 - i * 2
    box(c, u, v - 3, 2, 6, '#92543a')
    box(c, u, v - 3, 1, 4, '#fff0b7')
    box(c, u - 2, v, 4, 1, '#ffe8ae')
  }
  tree(c, x - 20, y - 2, 7 + (h.kind % 3), h.slot % 2 === 0)
  oval(c, x + 18, y + 2, 5, 3, '#4e8d42')
  oval(c, x + 17, y + 1, 5, 3, '#6bbc3a')
  flower(c, x + 17, y, '#ffe862')
  flower(c, x - 13, y + 8, '#fffad7')
  flower(c, x - 9, y + 10, '#fa7154')
  // A tiny mailbox by the path.
  box(c, x + 8, y + 5, 1, 6, '#7c4832')
  box(c, x + 6, y + 4, 5, 4, '#7a3028')
  box(c, x + 6, y + 4, 4, 3, '#ec5334')
  box(c, x + 7, y + 5, 2, 1, '#ffecb6')
  box(c, x + 10, y + 2, 1, 3, '#854134')
  box(c, x + 11, y + 2, 2, 1, '#f44924')
}

function rotor(c: C, { x, y }: Spot, t: number) {
  const centre = { x, y: y - 19 }
  for (let i = 0; i < 4; i++) {
    const angle = t * 0.78 + (i * Math.PI) / 2
    const point = (r: number) => ({
      x: x + Math.round(r * Math.cos(angle)),
      y: y - 19 + Math.round(r * Math.sin(angle)),
    })
    path(c, [centre, point(16)], '#653827', 2)
    path(c, [point(6), point(16)], '#844f2f', 5)
    path(c, [point(6), point(16)], '#fff0b0', 3)
  }
  oval(c, x, y - 19, 2, 2, '#733930')
  box(c, x - 1, y - 20, 2, 2, '#efad5d')
}

function smoke(c: C, p: Spot, kind: number, t: number) {
  if (kind === 3) return rotor(c, p, t)
  if (kind === 6 || kind >= 9) return
  const y = p.y + 4 - ([2, 7].includes(kind) ? 35 : 27)
  for (let j = 0; j < 3; j++) {
    const age = (t * 0.33 + j / 3 + p.x * 0.03) % 1
    c.globalAlpha = (1 - age) * 0.72
    oval(
      c,
      p.x + 8 + Math.round(age * 7),
      Math.round(y - 17 * age),
      1 + Math.floor(age * 3),
      1 + Math.floor(age * 2),
      '#fffde8',
    )
  }
  c.globalAlpha = 1
}

function water(c: C, shore: number[], t: number) {
  for (let i = 0; i < 80; i++) {
    const seed = i * 163
    const x = (seed + Math.floor(t * 4)) % width
    const y = shore[x] + 12 + (seed % 14)
    box(c, x, y, 2 + (i % 6), 1, Math.cos(i + t) > 0 ? '#62d1e8' : '#baf3ed')
  }
  // A duck and her two ducklings.
  for (let i = 0; i < 3; i++) {
    const x = Math.floor(centre.x - 122 + ((t * 5 + 62 - i * 10) % 190))
    const y = shore[x] + 23 + Math.round(Math.sin(t * 2 + i))
    oval(c, x, y + 1, 5 - i, 1, '#b2ecf6')
    oval(c, x, y - 1, i ? 2 : 4, i ? 1 : 2, i ? '#ffcd52' : '#fff9d6')
    box(c, x + (i ? 1 : 2), y - (i ? 3 : 5), i ? 2 : 3, i ? 2 : 4, i ? '#ffcd52' : '#fff9d6')
    box(c, x + (i ? 3 : 5), y - (i ? 2 : 4), 2, 1, '#ed8037')
    box(c, x + (i ? 2 : 4), y - (i ? 3 : 5), 1, 1, '#49302a')
  }
}

function build(c: C, home: Building, t: number) {
  const { x, y } = sites[home.slot]
  const p = Math.min(1, Math.max(0, (t - 0.24) / 0.54))
  const rise = Math.sin(p * Math.PI) * 4
  c.save()
  c.beginPath()
  c.rect(x - 24, y + 7 - p * 46, 48, p * 46)
  c.clip()
  house(c, x, y + 4 - Math.round(rise), home.kind, false)
  c.restore()
  if (t > 0 && t < 1.4) {
    for (let n = 0; n < 12; n++) {
      const f = t - 0.23 - (n % 3) * 0.04
      if (f < 0 || f > 1) continue
      const u = x + Math.sin(n * 2.7) * (13 + f * 17),
        v = y + 5 - f * (n % 3 === 0 ? 36 : 14)
      c.globalAlpha = 1 - f
      if (n % 3 === 0) {
        box(c, u - 2, v, 5, 1, '#ffffcb')
        box(c, u, v - 2, 1, 5, '#ffffcb')
      } else oval(c, u, v, 3, 2, '#fff0b6')
    }
    c.globalAlpha = 1
  }
}

// Cache scenery and replay only the small moving layers while the map is visible.
export function cityScene(
  houses: House[],
  selected: string,
  previous: House[],
  canvas: HTMLCanvasElement,
  ground: HTMLCanvasElement,
) {
  const buildings = houses
    .filter((h): h is Building => h.slot !== null)
    .sort((a, b) => sites[a.slot].y - sites[b.slot].y)
  const occupied = buildings.map((h) => h.slot)
  const available = openSlots(occupied)
  const shore = bank([...occupied, ...available])
  const track = trail([...occupied, ...available])
  const roadsNow = streets(occupied)
  const roadsThen = new Set(
    streets(previous.flatMap((h) => (h.slot === null ? [] : [h.slot]))).map((e) => e.id),
  )
  const recent = buildings.find((h) => previous.some((p) => p.id === h.id && p.slot !== h.slot))
  const loops = circuits(roadsNow)
  const paths = loops.map(pavement)
  const scenery = layer()
  const front = layer()
  const base = ground.getContext('2d', { alpha: false })!
  base.setTransform(2, 0, 0, 2, 0, 0)
  base.imageSmoothingEnabled = false
  const roads = roadLayer(roadsNow, roadsThen)
  const bridge = footbridge(shore)
  park(scenery, [...occupied, ...available], shore, track)
  for (const i of available) {
    const border = corners(sites[i], 0.75)
    path(scenery, [...border, border[0]], '#6a9c39', 1.25, [3, 3])
  }
  for (const h of buildings) {
    garden(scenery, h, h.id === selected)
    if (!recent || h !== recent) house(front, sites[h.slot].x, sites[h.slot].y + 4, h.kind, false)
  }
  const c = canvas.getContext('2d')!
  c.setTransform(2, 0, 0, 2, 0, 0)
  c.imageSmoothingEnabled = false
  const left = Math.min(...occupied.map((i) => sites[i].x)) - 22
  const right = Math.max(...occupied.map((i) => sites[i].x)) + 22
  const top = Math.min(...occupied.map((i) => sites[i].y)) - 40
  const bottom = Math.max(...occupied.map((i) => sites[i].y)) + 9
  let lastGrowth = -1
  return (time: number, elapsed: number) => {
    const growth = recent ? Math.min(elapsed / 0.43, 1) : 1
    if (lastGrowth !== growth) {
      base.drawImage(scenery.canvas, 0, 0)
      roads(base, growth)
      lastGrowth = growth
    }
    c.clearRect(0, 0, width, height)
    water(c, shore, time)
    bridge(c)
    alongBank(c, shore, time)
    for (let i = 0; i < 8; i++) {
      const x = (time * 16 + (i * width) / 8 + (i % 2) * 57) % width
      pedestrian(c, x, level(track, x) + (i % 2 ? 2 : -1), 1, time * 10 + i, i, true)
    }
    if (growth === 1) {
      loops.forEach((loop, index) => {
        const count = Math.ceil(loop.length / 5)
        for (let i = 0; i < count; i++) {
          const n = (time * 0.49 + ((i + 0.39) * loop.length) / count) % loop.length
          drive(c, loop, n, index + i)
        }
        const path = paths[index]
        for (let i = 0; i < path.length; i += 7) {
          const n = (time * 0.16 + i) % path.length
          const a = path[Math.floor(n)],
            b = path[(Math.floor(n) + 1) % path.length]
          pedestrian(
            c,
            a.x + (b.x - a.x) * (n % 1),
            a.y + (b.y - a.y) * (n % 1),
            b.x > a.x ? 1 : -1,
            time * 6 + i,
            index + i,
          )
        }
      })
    }
    // Only copy the occupied rectangle of the foreground, not the whole scene.
    if (buildings.length)
      c.drawImage(
        front.canvas,
        left,
        top,
        right - left,
        bottom - top,
        left,
        top,
        right - left,
        bottom - top,
      )
    if (recent) build(c, recent, elapsed)
    for (const h of buildings) if (h !== recent || elapsed > 0.9) smoke(c, sites[h.slot], h.kind, time)
  }
}
