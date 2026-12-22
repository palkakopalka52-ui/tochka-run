import { inArea, lengthFrom, validPoint } from './shared.ts'
import type { Point, WalkingRoute } from './shared.ts'

// Local equirectangular metres for indexing and search only. The reported length
// is the sum of geodesic distances along the resulting OSM geometry.
const latScale = 111195
function projection(base?: Point) {
  const scale = latScale * Math.cos(((base?.lat ?? 47.25) * Math.PI) / 180)
  return {
    east: (p: Point) => (p.lon - (base?.lon ?? 39.55)) * scale,
    north: (p: Point) => (p.lat - (base?.lat ?? 47.18)) * latScale,
  }
}
const snapRadius = 40
const cell = (v: number) => Math.floor(v / 100)
const cellId = (x: number, y: number) => x * 1024 + y

function loadGraph(
  [coords, segments]: [number[], number[]],
  { east, north }: ReturnType<typeof projection>,
) {
  const n = coords.length / 2
  const x = new Float64Array(n),
    y = new Float64Array(n)
  const points: Point[] = []
  for (let i = 0; i < n; i++) {
    const p = { lat: coords[2 * i] / 1e7, lon: coords[2 * i + 1] / 1e7 }
    points.push(p)
    x[i] = east(p)
    y[i] = north(p)
  }

  // Every physical segment owns two arc indices. Only allowed directions enter
  // the adjacency lists. An intersection needs a shared graph vertex.
  const arcs = segments.length / 2
  const head = new Int32Array(n).fill(-1)
  const to = new Int32Array(arcs),
    next = new Int32Array(arcs)
  const cost = new Float64Array(arcs)
  const grid = new Map<number, number[]>()
  function link(i: number, a: number, b: number, length: number, penalty: number) {
    to[i] = b
    if (!penalty) return
    cost[i] = (length * penalty) / 100
    next[i] = head[a]
    head[a] = i
  }
  for (let i = 0; i < segments.length; i += 4) {
    const a = segments[i],
      b = segments[i + 1],
      edge = i / 2
    const length = Math.hypot(x[a] - x[b], y[a] - y[b])
    link(edge, a, b, length, segments[i + 2])
    link(edge + 1, b, a, length, segments[i + 3])
    for (let gx = cell(Math.min(x[a], x[b])); gx <= cell(Math.max(x[a], x[b])); gx++) {
      for (let gy = cell(Math.min(y[a], y[b])); gy <= cell(Math.max(y[a], y[b])); gy++) {
        const key = cellId(gx, gy)
        const bucket = grid.get(key)
        if (bucket) bucket.push(edge)
        else grid.set(key, [edge])
      }
    }
  }
  return { x, y, points, head, to, next, cost, grid }
}

// Priority queue for A*. A better path supersedes any queued entry for the same node.
type Entry = { node: number; g: number; estimate: number }
class Queue {
  entries: Entry[] = []
  push(entry: Entry) {
    const q = this.entries
    let i = q.length
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (q[parent].estimate <= entry.estimate) break
      q[i] = q[parent]
      i = parent
    }
    q[i] = entry
  }
  pop() {
    const q = this.entries,
      first = q[0],
      last = q.pop()!
    if (q.length) {
      let i = 0
      while (i * 2 + 1 < q.length) {
        let child = i * 2 + 1
        if (child + 1 < q.length && q[child + 1].estimate < q[child].estimate) child++
        if (q[child].estimate >= last.estimate) break
        q[i] = q[child]
        i = child
      }
      q[i] = last
    }
    return first
  }
}

export function createRouter(data: [number[], number[]], base?: Point, startLimit = 95) {
  const project = projection(base)
  const { east, north } = project
  const graph = loadGraph(data, project)
  // Reuse the workspace across synchronous searches in this process or Web Worker.
  const score = new Float64Array(graph.points.length),
    prev = new Int32Array(graph.points.length)
  type Snap = { edge: number; t: number; point: Point }

  function snap(p: Point, snapLimit = snapRadius): Snap | null {
    if (!validPoint(p) || (!base && !inArea(p))) return null
    const { x, y, to, grid } = graph,
      px = east(p),
      py = north(p)
    let best = snapLimit ** 2,
      found: Snap | null = null
    for (let gx = cell(px - snapLimit); gx <= cell(px + snapLimit); gx++) {
      for (let gy = cell(py - snapLimit); gy <= cell(py + snapLimit); gy++) {
        for (const edge of grid.get(cellId(gx, gy)) ?? []) {
          const a = to[edge + 1],
            b = to[edge]
          const dx = x[b] - x[a],
            dy = y[b] - y[a]
          const t = Math.max(0, Math.min(1, ((px - x[a]) * dx + (py - y[a]) * dy) / (dx * dx + dy * dy)))
          const d = (x[a] + t * dx - px) ** 2 + (y[a] + t * dy - py) ** 2
          if (d > best) continue
          best = d
          const u = graph.points[a],
            v = graph.points[b]
          found = {
            edge,
            t,
            point: { lat: u.lat + t * (v.lat - u.lat), lon: u.lon + t * (v.lon - u.lon) },
          }
        }
      }
    }
    return found
  }

  function partial(edge: number, t: number) {
    if (t === 0) return 0
    return graph.cost[edge] ? graph.cost[edge] * t : Infinity
  }

  function leg(start: Snap, end: Snap): Point[] | null {
    const { head, next, cost, to, x, y, points } = graph
    const queue = new Queue()
    score.fill(Infinity)
    let best = Infinity,
      final = -1
    const tx = east(end.point),
      ty = north(end.point)
    function relax(node: number, g: number, parent: number) {
      if (g >= score[node]) return
      const estimate = g + Math.sqrt((x[node] - tx) ** 2 + (y[node] - ty) ** 2)
      if (estimate >= best) return
      score[node] = g
      prev[node] = parent
      queue.push({ node, g, estimate })
    }
    // Virtual endpoints inside a segment must respect the allowed directions,
    // including when both points lie between the same two OSM nodes.
    if (start.edge === end.edge) {
      const dt = end.t - start.t
      best = partial(start.edge + (dt < 0 ? 1 : 0), Math.abs(dt))
    }
    relax(to[start.edge], partial(start.edge, 1 - start.t), -1)
    relax(to[start.edge + 1], partial(start.edge + 1, start.t), -1)
    while (queue.entries.length) {
      const { node, g, estimate } = queue.pop()
      if (estimate >= best) break
      if (g !== score[node]) continue
      let tail = Infinity
      if (node === to[end.edge + 1]) tail = partial(end.edge, end.t)
      if (node === to[end.edge]) tail = partial(end.edge + 1, 1 - end.t)
      if (g + tail < best) {
        best = g + tail
        final = node
      }
      for (let i = head[node]; i !== -1; i = next[i]) relax(to[i], g + cost[i], node)
    }
    if (!Number.isFinite(best)) return null
    const path = [end.point]
    for (let i = final; i !== -1; i = prev[i]) path.push(points[i])
    path.push(start.point)
    return path.reverse()
  }

  return function walk(start: Point, points: Point[], editor = false): WalkingRoute | null {
    if (points.length < 1 || points.length > 12) return null
    let from = snap(start, base ? startLimit : snapRadius)
    if (!from) return null

    const path: Point[] = []
    const ends: number[] = []
    const stops: Point[] = []
    let meters = 0
    for (const p of points) {
      const target = snap(p, editor ? 90 : snapRadius)
      if (!target) return null
      stops.push(target.point)
      const section = leg(from, target)
      if (!section) return null
      meters += lengthFrom(section[0], section)
      ends.push(Math.round(meters))
      for (const node of section) {
        const last = path.at(-1)
        if (!last || last.lat !== node.lat || last.lon !== node.lon) path.push({ ...node })
      }
      from = target
    }
    if (path.length < 2 || Math.round(meters) === 0) return null
    return { path, meters: Math.round(meters), ends, stops }
  }
}
