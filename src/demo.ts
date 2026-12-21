import { center, inArea, lengthFrom, monthKey } from '../shared.ts'
import type { State, Point, WalkingRoute, Run, Leader } from '../shared.ts'
import { candidates, checkPlot, kinds, noPath } from '../challenges.ts'

const key = 'tochka-run:demo-v1'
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
}
function initial(): State {
  const now = Date.now()
  const history = [3250, 5120, 1880].map((meters, i) => {
    const ended = now - (3 - i) * 86400000
    return {
      id: randomId(),
      name: ['Театральная площадь', 'Парк Островского', 'Парк Строителей'][i],
      level: [1, 2, 0][i],
      radius: meters - 300,
      created: ended - meters * 360,
      ended,
      status: 'done' as const,
      meters,
      seconds: Math.round(meters * 0.36),
    }
  })
  const houses = history.map((r, i) => ({ id: randomId(), runId: r.id, kind: i, slot: [5, 6, 9][i] }))
  return {
    name: 'Бегун',
    visible: false,
    active: null,
    routes: [],
    history: history.reverse(),
    houses: houses.reverse(),
  }
}
function leaders(state: State, month: string) {
  const done = state.history.filter(
    (r) => r.status === 'done' && r.level !== null && monthKey(r.ended) === month,
  )
  const rows: Leader[] =
    month === monthKey(Date.now())
      ? [
          { name: 'Даша', me: false, best: 3780, longest: 5520, total: 24360, runs: 6 },
          { name: 'Костя', me: false, best: 5760, longest: 7620, total: 21050, runs: 4 },
          { name: 'Ника', me: false, best: 1930, longest: 2710, total: 16870, runs: 8 },
        ]
      : []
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
function plan(points: Point[], editor = false): Promise<WalkingRoute | null> {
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
      if (e.data.error) return fail()
      remove()
      resolve(e.data.result)
    }
    w.addEventListener('message', onMessage)
    w.addEventListener('error', fail)
    w.postMessage({ id, points, editor })
  })
}
async function route(points: Point[], editor = false) {
  const p = await plan(points, editor)
  if (!p) throw Error(noPath)
  return p
}
async function change(s: State, a: Input) {
  const active = s.active
  switch (a.type) {
    case 'draw':
    case 'custom': {
      if (active) break
      let name: string, points: Point[], level: number | null
      if (a.type === 'draw') {
        const pool = candidates(center, a.level)
        const goal = pool[pick(pool.length)]
        name = goal.name
        points = [{ lat: goal.lat, lon: goal.lon }]
        level = a.level
      } else {
        const saved = s.routes.find((r) => r.id === a.routeId)
        if (!saved) throw Error('Маршрут удалён.')
        name = saved.name
        points = saved.points
        level = null
      }
      const radius = Math.round(lengthFrom(center, points))
      if (radius < 100) throw Error('Выбери маршрут длиной хотя бы 100 м.')
      s.active = {
        id: randomId(),
        name,
        created: Date.now(),
        radius,
        level,
        start: center,
        points,
        plan: await route(points),
      }
      break
    }
    case 'finish':
    case 'decline': {
      if (!active || active.id !== a.id) break
      const { id, name, level, radius, created }: Run = active
      const finished = a.type === 'finish'
      const meters = finished ? active.plan!.meters : 0
      s.history.unshift({
        id,
        name,
        level,
        radius,
        created,
        meters,
        ended: Date.now(),
        seconds: Math.round(meters * 0.36),
        status: finished ? 'done' : 'declined',
      })
      if (finished && level !== null) {
        const bag = kinds(s.houses)
        s.houses.unshift({ id: randomId(), runId: id, kind: bag[pick(bag.length)], slot: null })
      }
      s.active = null
      break
    }
    case 'save': {
      if (s.routes.length >= 50) throw Error('В коллекции 50 маршрутов. Удали один из них.')
      if (!a.name.trim() || !a.points.length || a.points.length > 12 || !a.points.every(inArea))
        throw Error('Проверь название и точки маршрута.')
      await route(a.points)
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
      throw Error('В демоверсии это действие недоступно.')
  }
}
export async function demoApi(url: string, body?: unknown) {
  const request = new URL(url, location.href)
  const endpoint = url.split('?')[0]
  if (endpoint === 'route') return route((body as Input).points, true)
  const handle = async () => {
    if (endpoint === 'delete') {
      localStorage.removeItem(key)
      return { ok: true }
    }
    const saved = localStorage.getItem(key)
    const s: State = saved ? JSON.parse(saved) : initial()
    if (endpoint === 'rankings') return leaders(s, request.searchParams.get('month') ?? '')
    if (endpoint === 'action') await change(s, body as Input)
    if (!saved || endpoint === 'action') localStorage.setItem(key, JSON.stringify(s))
    return s
  }
  return navigator.locks ? navigator.locks.request(key, handle) : handle()
}
