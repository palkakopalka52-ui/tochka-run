import { validPoint, checkTrack, inArea, lengthFrom, monthKey, precise } from '../shared.ts'
import type { State, Point, WalkingRoute, Run, Leader, Mode, Sample } from '../shared.ts'
import { rewardKind } from '../rewards.ts'
import { candidates, checkPlot, noPath } from '../challenges.ts'

const legacyKey = 'tochka-run:demo-v1'
const key = 'tochka-run:local-v2'
type Store = Record<Mode, State>
const randomId = () => crypto.randomUUID()
const pick = (n: number) => Math.floor(Math.random() * n)
type Input = {
  type: string
  name: string
  id: string
  routeId: string
  slot: number | null
  level: number
  points: Point[]
  start: Point
  samples: Sample[]
}
function initial(): State {
  return { name: 'Бегун', visible: false, active: null, routes: [], history: [], houses: [] }
}
function readStore(): Store {
  const saved = localStorage.getItem(key)
  if (saved) return JSON.parse(saved)
  const legacy = localStorage.getItem(legacyKey)
  const demo: State = legacy ? JSON.parse(legacy) : initial()
  // Only migrate the original trio of generated examples. Keep user activity.
  const examples = demo.history.slice(-3).reverse()
  if (
    examples.length === 3 &&
    examples.every(
      (r, i) =>
        r.name === ['Театральная площадь', 'Парк Островского', 'Парк Строителей'][i] &&
        r.meters === [3250, 5120, 1880][i] &&
        r.ended - r.created === r.meters * 360 &&
        demo.houses.some((h) => h.runId === r.id && h.kind === i),
    )
  ) {
    demo.history = demo.history.slice(0, -3)
    demo.houses = demo.houses.filter((h) => !examples.some((r) => r.id === h.runId))
  }
  return { demo, gps: initial() }
}
function leaders(state: State, month: string) {
  const done = state.history.filter(
    (r) => r.status === 'done' && r.level !== null && monthKey(r.ended) === month,
  )
  const rows: Leader[] = []
  if (done.length)
    rows.push({
      name: state.name,
      me: true,
      best: Math.max(...done.map((r) => r.radius)),
      longest: Math.max(...done.map((r) => r.meters)),
      total: done.reduce((m, r) => m + r.meters, 0),
      runs: done.length,
    })
  return rows
}
let worker: Worker | undefined
let counter = 0
function plan<T = WalkingRoute | null>(
  start: Point,
  points: Point[],
  editor = false,
  level?: number,
  simulation = false,
): Promise<T> {
  const id = ++counter
  const w = (worker ??= new Worker(new URL('./walk.worker.ts', import.meta.url), { type: 'module' }))
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(fail, 25000)
    function remove() {
      clearTimeout(timeout)
      w.removeEventListener('message', onMessage)
      w.removeEventListener('error', fail)
    }
    function fail() {
      remove()
      w.terminate()
      if (worker === w) worker = undefined
      reject(Error('Не загрузились пешеходные дорожки. Проверь интернет и попробуй снова.'))
    }
    function onMessage(e: MessageEvent) {
      if (e.data.id !== id) return
      remove()
      if (e.data.error) return reject(Error(e.data.error))
      resolve(e.data.result)
    }
    w.addEventListener('message', onMessage)
    w.addEventListener('error', fail)
    w.postMessage({ id, start, points, editor, level, simulation })
  })
}
async function route(start: Point, points: Point[], editor = false) {
  const p = await plan(start, points, editor)
  if (!p) throw Error(noPath)
  return p
}
async function change(s: State, a: Input, mode: Mode) {
  const active = s.active
  let start = a.start
  switch (a.type) {
    case 'draw':
    case 'custom': {
      if (active) break
      if (!validPoint(start)) throw Error('Выбери старт на карте.')
      let name: string, points: Point[], level: number | null
      let path: WalkingRoute | null = null
      if (a.type === 'draw') {
        if (!inArea(start)) {
          const { goal, plan: pathToGoal } = await plan<{
            goal: Point & { name: string }
            plan: WalkingRoute
          }>(start, [], false, a.level, mode === 'demo')
          if (mode === 'demo') start = pathToGoal.path[0]
          name = goal.name
          points = [{ lat: goal.lat, lon: goal.lon }]
          path = pathToGoal
        } else {
          const pool = candidates(start, a.level)
          do {
            const [goal] = pool.splice(pick(pool.length), 1)
            name = goal.name
            points = [{ lat: goal.lat, lon: goal.lon }]
            path = await plan(start, points)
          } while (!path && pool.length)
          if (!path) throw Error('Не удалось построить путь. Подойди к дорожке или увеличь радиус.')
        }
        level = a.level
      } else {
        const saved = s.routes.find((r) => r.id === a.routeId)
        if (!saved) throw Error('Маршрут удалён.')
        name = saved.name
        points = saved.points
        level = null
      }
      const radius = Math.round(lengthFrom(start, points))
      if (radius < 100) throw Error('Выбери маршрут длиной хотя бы 100 м.')
      s.active = {
        id: randomId(),
        name,
        created: Date.now(),
        radius,
        level,
        start,
        points,
        plan: path ?? (await route(start, points)),
      }
      break
    }
    case 'finish':
    case 'decline': {
      if (!active || active.id !== a.id) break
      const { id, name, level, radius, created }: Run = active
      const finished = a.type === 'finish'
      const planned = active.plan!.meters
      const { meters, seconds } = !finished
        ? { meters: 0, seconds: 0 }
        : mode === 'gps'
          ? checkTrack(active, a.samples, Date.now(), 'local')
          : { meters: planned, seconds: Math.round(planned * 0.36) }
      s.history.unshift({
        id,
        name,
        level,
        radius,
        created,
        meters,
        ended: Date.now(),
        seconds,
        ...(finished && mode === 'gps' && a.samples.some((s) => !precise(s.accuracy))
          ? { precision: 'approximate' }
          : {}),
        status: finished ? 'done' : 'declined',
      })
      if (finished && level !== null) {
        s.houses.unshift({ id: randomId(), runId: id, kind: rewardKind(), slot: null })
      }
      s.active = null
      break
    }
    case 'save': {
      if (s.routes.length >= 50) throw Error('В коллекции 50 маршрутов. Удали один из них.')
      if (!a.name.trim() || !a.points.length || a.points.length > 12 || !a.points.every(validPoint))
        throw Error('Проверь название и точки маршрута.')
      await route(start, a.points)
      s.routes.unshift({ id: randomId(), name: a.name.trim(), points: a.points })
      break
    }
    case 'remove':
      s.routes = s.routes.filter((r) => r.id !== a.id)
      break
    case 'place':
      checkPlot(s.houses, a.id, a.slot)
      s.houses.find((h) => h.id === a.id)!.slot = a.slot
      break
    default:
      throw Error('Эта функция скоро станет доступна.')
  }
}
export async function demoApi(url: string, body?: unknown) {
  const request = new URL(url, location.href)
  const endpoint = url.split('?')[0]
  const mode: Mode = request.searchParams.get('mode') === 'gps' ? 'gps' : 'demo'
  if (endpoint === 'route') {
    const { start, points } = body as Input
    return route(start, points, true)
  }
  const handle = async () => {
    if (endpoint === 'delete') {
      localStorage.removeItem(key)
      localStorage.removeItem(legacyKey)
      return { ok: true }
    }
    const store = readStore()
    for (const profile of [store.demo, store.gps]) {
      if (profile.active && profile.active.created <= Date.now() - 90 * 86400000) profile.active = null
    }
    const s = store[mode]
    if (endpoint === 'rankings') return leaders(s, request.searchParams.get('month') ?? '')
    if (endpoint === 'action') {
      const input = body as Input
      if (input.type === 'profile') {
        const name = input.name.trim()
        if (!name || name.length > 30) throw Error('Введи псевдоним от 1 до 30 символов.')
        store.demo.name = store.gps.name = name
      } else await change(s, input, mode)
    }
    localStorage.setItem(key, JSON.stringify(store))
    localStorage.removeItem(legacyKey)
    return s
  }
  return navigator.locks ? navigator.locks.request(key, handle) : handle()
}
