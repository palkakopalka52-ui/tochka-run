import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { nearestCity } from './cities.ts'
import { createRouter } from './walk-core.ts'
import { distance, limits, minimum, Problem, validPoint } from './shared.ts'
import type { Point, WalkingRoute } from './shared.ts'

const tiles = 2 ** 14,
  extent = 4096
const unavailable = () => new Problem('Не удалось загрузить дорожки. Проверь интернет и повтори.', 503)
const origin = 'https://tiles.openfreemap.org/planet'
const headers =
  typeof window === 'undefined' && typeof process !== 'undefined' && process.versions?.node
    ? { 'User-Agent': 'TochkaRun/1.0 (+https://github.com/palkakopalka52-ui/tochka-run)' }
    : undefined
let template: Promise<string> | undefined
const cache = new Map<string, Promise<Uint8Array>>()
let active = 0
const waiting: (() => void)[] = []
async function loadTile(key: string) {
  if (active >= 4) await new Promise<void>((resolve) => waiting.push(resolve))
  else active++
  const get = async (url: string) => {
    const response = await fetch(url, {
      headers,
      credentials: 'omit',
      referrerPolicy: 'strict-origin',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw unavailable()
    return response
  }
  try {
    template ??= get(origin)
      .then((r) => r.json())
      .then((data) => {
        const t = data?.tiles?.[0]
        if (
          typeof t !== 'string' ||
          !/^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(
            t,
          )
        )
          throw unavailable()
        return t
      })
    const url = (await template).replace('{z}/{x}/{y}', '14/' + key)
    const result = await get(url)
    return new Uint8Array(await result.arrayBuffer())
  } catch {
    template = undefined
    cache.delete(key)
    throw unavailable()
  } finally {
    const resume = waiting.shift()
    if (resume) resume()
    else active--
  }
}
function tile(key: string) {
  if (!cache.has(key)) {
    if (cache.size >= 36) cache.delete(cache.keys().next().value!)
    cache.set(key, loadTile(key))
  }
  return cache.get(key)!
}
const radians = Math.PI / 180
function project(p: Point) {
  return {
    x: ((p.lon + 180) / 360) * tiles,
    y: ((1 - Math.asinh(Math.tan(p.lat * radians)) / Math.PI) / 2) * tiles,
  }
}
function unproject(x: number, y: number): Point {
  return {
    lon: (x / extent / tiles) * 360 - 180,
    lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / extent / tiles))) / radians,
  }
}
// Request a corridor around the proposed walk, never exact coordinates or the recorded track.
export function corridor(start: Point, points: Point[]) {
  if (!validPoint(start) || !points.length || points.length > 12 || !points.every(validPoint))
    throw new Problem('Проверь точки на карте.')
  const keys = new Set<string>()
  let a = project(start)
  for (const p of points) {
    const b = project(p)
    const n = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) * 4))
    if (n > 128) throw new Problem('Выбери точки ближе друг к другу.')
    for (let i = 0; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n,
        y = a.y + ((b.y - a.y) * i) / n
      for (let u = Math.max(0, Math.floor(x - 0.54)); u <= Math.min(tiles - 1, x + 0.54); u++)
        for (let v = Math.max(0, Math.floor(y - 0.54)); v <= Math.min(tiles - 1, y + 0.54); v++)
          keys.add(u + '/' + v)
    }
    a = b
  }
  if (keys.size > 44) throw new Problem('Маршрут слишком большой. Приблизь точки друг к другу.')
  return [...keys]
}
const publicPlaces = new Set([
  'park',
  'garden',
  'attraction',
  'museum',
  'library',
  'theatre',
  'monument',
  'viewpoint',
  'stadium',
  'town_hall',
  'arts_centre',
  'fountain',
  'information',
])
type Label = Point & { name: string; landmark: boolean }
type Tags = Record<string, string | number | boolean>
export function footCost(p: Tags) {
  if (
    p.indoor ||
    p.ramp ||
    ['no', 'private', 'customers', 'destination', 'permit'].includes(String(p.access)) ||
    p.foot === 'no' ||
    p.foot === 'private' ||
    p.foot === 'use_sidepath'
  )
    return 0
  if (p.class === 'path' && ['pedestrian', 'footway', 'steps', 'path'].includes(String(p.subclass)))
    return 100
  if (p.class === 'path' && ['yes', 'designated'].includes(String(p.foot))) return 110
  if (p.class === 'minor') return 140
  if (p.class === 'tertiary') return 185
  if (
    p.class === 'service' &&
    !['driveway', 'parking_aisle', 'drive-through'].includes(String(p.service))
  )
    return 155
  if (
    ['primary', 'secondary'].includes(String(p.class)) &&
    ['yes', 'designated'].includes(String(p.foot))
  )
    return 190
  return 0
}
async function graph(start: Point, keys: string[], simulation = false) {
  const coords: number[] = [],
    edges: number[] = [],
    labels: Label[] = []
  const nodes = new Map<number, number>()
  function vertex(x: number, y: number) {
    const key = x * 1e8 + y
    const old = nodes.get(key)
    if (old !== undefined) return old
    const idx = coords.length / 2,
      p = unproject(x, y)
    nodes.set(key, idx)
    coords.push(Math.round(p.lat * 1e7), Math.round(p.lon * 1e7))
    return idx
  }
  let bytes = 0
  for (let offset = 0; offset < keys.length; offset += 4) {
    const batch = keys.slice(offset, offset + 4)
    const data = await Promise.all(batch.map(tile))
    for (const [k, buffer] of data.entries()) {
      bytes += buffer.length
      if (bytes > 38_000_000)
        throw new Problem('Слишком много данных для этого маршрута. Уменьши радиус.')
      const [x, y] = batch[k].split('/').map(Number)
      const layers = new VectorTile(new PbfReader(buffer)).layers
      for (const name of ['transportation', 'transportation_name', 'poi']) {
        const l = layers[name]
        if (!l) continue
        for (let i = 0; i < l.length; i++) {
          const f = l.feature(i),
            props = f.properties
          if (name !== 'transportation') {
            const title = props['name:ru'] || props.name
            const landmark = name === 'poi'
            if (
              typeof title !== 'string' ||
              !title.trim() ||
              (landmark && !publicPlaces.has(String(props.class)))
            )
              continue
            if (
              !landmark &&
              !['minor', 'tertiary', 'service', 'path', 'secondary'].includes(String(props.class))
            )
              continue
            for (const line of f.loadGeometry()) {
              const p = line[Math.floor(line.length / 2)]
              if (p)
                labels.push({
                  ...unproject(x * extent + p.x, y * extent + p.y),
                  name: title.trim().slice(0, 90),
                  landmark,
                })
            }
            continue
          }
          if (f.type !== 2) continue
          const cost = footCost(props)
          if (!cost) continue
          // Only connect matching vertices, never inferred crossings of two lines.
          for (const line of f.loadGeometry()) {
            let last = -1
            for (const p of line) {
              const index = vertex(x * extent + p.x, y * extent + p.y)
              if (last !== -1 && last !== index) edges.push(last, index, cost, cost)
              last = index
            }
          }
        }
      }
    }
  }
  // Prefer a connected neighbourhood over a tiny isolated footway at the pin.
  // Never create a connector across a fence, a river or a grade-separated crossing.
  const n = coords.length / 2,
    parent = Int32Array.from({ length: n }, (_, i) => i),
    count = new Int32Array(n).fill(1)
  function find(x: number) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  for (let i = 0; i < edges.length; i += 4) {
    let a = find(edges[i]),
      b = find(edges[i + 1])
    if (a === b) continue
    if (count[a] < count[b]) [a, b] = [b, a]
    parent[b] = a
    count[a] += count[b]
  }
  const scale = Math.cos(start.lat * radians)
  const startLimit = simulation ? 650 : 95
  const near = new Map<number, number>()
  for (let i = 0; i < edges.length; i += 4) {
    const a = edges[i],
      b = edges[i + 1]
    const ax = (coords[2 * a] / 1e7 - start.lat) * 111195,
      ay = (coords[2 * a + 1] / 1e7 - start.lon) * 111195 * scale
    const dx = (coords[2 * b] - coords[2 * a]) * 0.0111195,
      dy = (coords[2 * b + 1] - coords[2 * a + 1]) * 0.0111195 * scale
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    const d = Math.hypot(ax + t * dx, ay + t * dy)
    const id = find(a)
    if (d <= startLimit && d < (near.get(id) ?? Infinity)) near.set(id, d)
  }
  const value = (id: number) => Math.min(count[id], 500) - Math.max(0, near.get(id)! - 60) * 0.45
  const components = [...near.keys()].sort((a, b) => value(b) - value(a))
  const roots = components.slice(0, 3)
  const networks = roots.map((root) => {
    const segments: number[] = []
    for (let i = 0; i < edges.length; i += 4)
      if (find(edges[i]) === root) segments.push(edges[i], edges[i + 1], edges[i + 2], edges[i + 3])
    return createRouter([coords, segments], start, startLimit)
  })
  function walk(a: Point, points: Point[], editor = false) {
    for (const route of networks) {
      const plan = route(a, points, editor)
      if (plan) return plan
    }
    return null
  }
  return { walk, labels }
}
export async function regionalRoute(
  start: Point,
  points: Point[],
  editor = false,
): Promise<WalkingRoute | null> {
  const { walk } = await graph(start, corridor(start, points))
  return walk(start, points, editor)
}
export async function regionalDraw(
  start: Point,
  level: number,
  simulation = false,
): Promise<{ goal: Point & { name: string }; plan: WalkingRoute }> {
  if (!Number.isInteger(level) || level < 0 || level > 3) throw new Problem('Выбери радиус.')
  const upper = level === 3 ? 16000 : limits[level]
  const angle = Math.random() * 2 * Math.PI
  const reach = Math.min(upper, 37000 * Math.cos(start.lat * radians))
  const lower = Math.max(minimum, 0.45 * reach)
  const meters = lower + (0.95 * reach - lower) * Math.random()
  const target = {
    lat: start.lat + (Math.cos(angle) * meters) / 111195,
    lon: start.lon + (Math.sin(angle) * meters) / (111195 * Math.cos(start.lat * radians)),
  }
  const keys = corridor(start, [target])
  // Small towns may have only a few named streets on one side of the centre.
  if (keys.length < 9) {
    const c = project(start)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const x = Math.floor(c.x) + i,
          y = Math.floor(c.y) + j
        const key = x + '/' + y
        if (x >= 0 && y >= 0 && x < tiles && y < tiles && !keys.includes(key)) keys.push(key)
      }
  }
  const { walk, labels } = await graph(start, keys, simulation)
  const possible = labels
    .filter((p) => {
      const d = distance(start, p)
      return d >= minimum - 90 && d <= upper + 90
    })
    .map((p) => ({ p, priority: distance(p, target) + (p.landmark ? 0 : 450) + Math.random() * 800 }))
    .sort((a, b) => a.priority - b.priority)
  for (const { p } of possible.slice(0, 350)) {
    const plan = walk(start, [p], true)
    if (!plan) continue
    const end = plan.stops[0],
      radius = distance(start, end)
    const fromRoad = distance(plan.path[0], end)
    if (
      radius >= minimum &&
      radius <= upper &&
      (!simulation || (fromRoad >= minimum && fromRoad <= upper)) &&
      plan.meters < radius * 3.5 &&
      distance(p, end) <= 90
    ) {
      const city = nearestCity(end)
      const name =
        distance(city, end) < 30000 && !p.name.includes(city.name) ? p.name + ', ' + city.name : p.name
      return { goal: { ...end, name }, plan }
    }
  }
  throw new Problem('Нет доступного пути к ориентиру. Попробуй другую улицу или радиус.')
}
