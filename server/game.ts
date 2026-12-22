import { DatabaseSync } from 'node:sqlite'
import { randomInt, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { candidates, checkPlot, noPath } from '../challenges.ts'
import { rewardKind } from '../rewards.ts'
import * as regional from '../regional.ts'
import { walk } from './walk.ts'
import { checkTrack, inArea, lengthFrom, Problem, validPoint } from '../shared.ts'
import type { Active, House, Leader, Mode, Point, Result, State, WalkingRoute } from '../shared.ts'

const point = z.object({ lat: z.number(), lon: z.number() }).refine(validPoint)
const name = z.string().trim().min(1).max(50)
const id = z.uuid()
export const retentionMs = 90 * 24 * 60 * 60 * 1000
const schema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('draw'), level: z.int().min(0).max(3), start: point }),
  z.object({ type: z.literal('custom'), routeId: id, start: point }),
  z.object({
    type: z.literal('finish'),
    id,
    samples: z
      .array(
        z.object({
          lat: z.number().min(-90).max(90),
          lon: z.number().min(-180).max(180),
          accuracy: z.number(),
          time: z.number(),
        }),
      )
      .max(30000),
  }),
  z.object({ type: z.literal('decline'), id }),
  z.object({ type: z.literal('place'), id, slot: z.int().min(0).max(63).nullable() }),
  z.object({ type: z.literal('save'), name, points: z.array(point).min(1).max(12) }),
  z.object({ type: z.literal('remove'), id }),
  z.object({ type: z.literal('profile'), name: name.max(30), visible: z.boolean() }),
])
type Action = z.infer<typeof schema>
type Planner = Pick<typeof regional, 'regionalDraw' | 'regionalRoute'>
type Prepared = { goal?: Point & { name: string }; plan: WalkingRoute }
function parseAction(input: unknown) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new Problem('Проверь данные и координаты точек.', 400)
  return parsed.data
}
const local = (start: Point, points: Point[]) => inArea(start) && points.every(inArea)

export function choose(start: Point, level: number) {
  const pool = candidates(start, level)
  while (pool.length) {
    const [goal] = pool.splice(randomInt(pool.length), 1)
    if (walk(start, [goal])) return goal
  }
  throw new Problem(
    'Не удалось построить путь до точек. Подойди к пешеходной дорожке или увеличь радиус.',
  )
}
const previewSchema = z.object({ start: point, points: z.array(point).min(1).max(12) }).strict()
export async function previewRoute(input: unknown, planner: Planner = regional) {
  const req = previewSchema.safeParse(input)
  if (!req.success) throw new Problem('Проверь точки на карте.', 400)
  const { start, points } = req.data
  const plan = local(start, points)
    ? walk(start, points, true)
    : await planner.regionalRoute(start, points, true)
  if (!plan) throw new Problem(noPath)
  return plan
}
export class Game {
  db: DatabaseSync
  private readonly planner: Planner
  private readonly pending = new Map<string, Promise<State>>()
  constructor(path: string, planner: Planner = regional) {
    this.planner = planner
    this.db = new DatabaseSync(path)
    this.db.exec(`
 PRAGMA foreign_keys=ON;
 PRAGMA journal_mode=WAL;
 PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, name TEXT DEFAULT 'Бегун',visible INTEGER DEFAULT 0,lastSeen INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,owner TEXT REFERENCES players,mode TEXT,level INTEGER,name TEXT,radius INTEGER,
 created INTEGER,status TEXT DEFAULT 'active', start TEXT,points TEXT,ended INTEGER,meters INTEGER,seconds INTEGER,plan TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS single_run ON runs(owner,mode) WHERE status='active';
 CREATE INDEX IF NOT EXISTS owner_history ON runs(owner,mode,ended);
 CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY,owner TEXT REFERENCES players,mode TEXT,runId TEXT UNIQUE REFERENCES runs,kind INTEGER,slot INTEGER, UNIQUE(owner,mode,slot));
 CREATE TABLE IF NOT EXISTS routes(id TEXT PRIMARY KEY,owner TEXT REFERENCES players,mode TEXT,name TEXT,points TEXT);
 CREATE INDEX IF NOT EXISTS active_created ON runs(created) WHERE status='active';
 CREATE INDEX IF NOT EXISTS routes_owner ON routes(owner);
 CREATE TRIGGER IF NOT EXISTS remove_player_data BEFORE DELETE ON players
 BEGIN
   DELETE FROM homes WHERE owner=OLD.id;
   DELETE FROM runs WHERE owner=OLD.id;
   DELETE FROM routes WHERE owner=OLD.id;
 END;
 `)
    if (
      !this.db
        .prepare('PRAGMA table_info(runs)')
        .all()
        .some((col) => col.name === 'plan')
    ) {
      this.db.exec('ALTER TABLE runs ADD COLUMN plan TEXT')
    }
    // Profiles created before this migration have no reliable last-use timestamp.
    if (
      !this.db
        .prepare('PRAGMA table_info(players)')
        .all()
        .some((col) => col.name === 'lastSeen')
    ) {
      this.db.exec('ALTER TABLE players ADD COLUMN lastSeen INTEGER NOT NULL DEFAULT 0')
      this.db.prepare('UPDATE players SET lastSeen=?').run(Date.now())
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS player_last_seen ON players(lastSeen)')
    this.cleanup()
  }
  newPlayer(key: string = randomUUID(), now = Date.now()) {
    this.db.prepare('INSERT INTO players(id,lastSeen) VALUES (?,?)').run(key, now)
    return key
  }
  exists(owner: string) {
    return !!this.db.prepare('SELECT 1 FROM players WHERE id=?').get(owner)
  }
  touch(owner: string, now = Date.now()) {
    return (
      this.db
        .prepare('UPDATE players SET lastSeen=? WHERE id=? AND lastSeen>?')
        .run(now, owner, now - retentionMs).changes === 1
    )
  }
  deletePlayer(owner: string) {
    // The trigger removes all children in the same SQLite statement, including demo data.
    this.db.prepare('DELETE FROM players WHERE id=?').run(owner)
  }
  cleanup(now = Date.now()) {
    const cutoff = now - retentionMs
    this.db.prepare('DELETE FROM players WHERE lastSeen<=?').run(cutoff)
    // Visiting other pages must not preserve a precise start location indefinitely.
    this.db.prepare("DELETE FROM runs WHERE status='active' AND created<=?").run(cutoff)
  }
  state(owner: string, mode: Mode): State {
    const u = this.db.prepare('SELECT name,visible FROM players WHERE id=?').get(owner)
    if (!u) throw new Problem('Обнови страницу для входа.', 403)
    const a = this.db
      .prepare(
        "SELECT id,name,radius,level,start,created,points,plan FROM runs WHERE owner=? AND mode=? AND status='active'",
      )
      .get(owner, mode)
    const active = a
      ? ({ ...a, start: JSON.parse(String(a.start)), points: JSON.parse(String(a.points)) } as Active)
      : null
    if (active) active.plan = a?.plan ? JSON.parse(String(a.plan)) : walk(active.start, active.points)
    const history = this.db
      .prepare(
        "SELECT id,name,level,radius,created,ended,status,meters,seconds FROM runs WHERE owner=? AND mode=? AND status!='active' ORDER BY ended DESC,rowid DESC",
      )
      .all(owner, mode) as Result[]
    const houses = this.db
      .prepare('SELECT id,kind,slot,runId FROM homes WHERE owner=? AND mode=? ORDER BY rowid DESC')
      .all(owner, mode) as House[]
    const routes = this.db
      .prepare('SELECT id,name,points FROM routes WHERE owner=? AND mode=? ORDER BY rowid DESC')
      .all(owner, mode)
      .map((r) => ({ name: String(r.name), id: String(r.id), points: JSON.parse(String(r.points)) }))
    return { name: String(u.name), visible: !!u.visible, active, history, houses, routes }
  }
  ranks(owner: string, month: string): Leader[] {
    const from = new Date(month + '-01T00:00:00+03:00'),
      to = new Date(from.getTime() + 32 * 86400000)
    const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1) - 10800000
    return this.db
      .prepare(
        `SELECT p.name,p.id=? AS me, MAX(r.radius) AS best, MAX(r.meters) AS longest, SUM(r.meters) AS total, COUNT(*) AS runs FROM runs r JOIN players p ON p.id=r.owner
 WHERE r.status='done' AND r.mode='gps' AND r.level IS NOT NULL AND p.visible=1 AND r.ended>=? AND r.ended<? GROUP BY p.id`,
      )
      .all(owner, from.getTime(), end)
      .map((row) => ({ ...row, me: !!row.me }) as Leader)
  }
  act(owner: string, mode: Mode, input: unknown, now = Date.now()) {
    return this.commit(owner, mode, parseAction(input), now)
  }
  async actAsync(owner: string, mode: Mode, input: unknown, now?: number) {
    const action = parseAction(input)
    if (action.type !== 'draw' && action.type !== 'custom')
      return this.commit(owner, mode, action, now ?? Date.now())

    // Two tabs may ask for a destination while the first is still loading its map.
    const key = owner + ':' + mode
    const pending = this.pending.get(key)
    if (pending) return pending
    const request = this.start(owner, mode, action, now)
    this.pending.set(key, request)
    try {
      return await request
    } finally {
      this.pending.delete(key)
    }
  }
  private async start(
    owner: string,
    mode: Mode,
    a: Extract<Action, { type: 'draw' | 'custom' }>,
    now?: number,
  ) {
    const state = this.state(owner, mode)
    if (state.active) return state
    let prepared: Prepared | undefined
    if (a.type === 'draw') {
      if (!inArea(a.start)) prepared = await this.planner.regionalDraw(a.start, a.level, mode === 'demo')
    } else {
      const route = state.routes.find((r) => r.id === a.routeId)
      if (!route) throw new Problem('Запись не найдена.', 404)
      if (!local(a.start, route.points)) {
        const plan = await this.planner.regionalRoute(a.start, route.points)
        if (!plan) throw new Problem(noPath)
        prepared = { plan }
      }
    }
    // Never hold a SQLite write lock across a network request. Recheck the
    // owner, active run and saved route under that lock before writing.
    return this.commit(owner, mode, a, now ?? Date.now(), prepared)
  }
  private commit(owner: string, mode: Mode, action: Action, now: number, prepared?: Prepared) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.change(owner, mode, action, now, prepared)
      const state = this.state(owner, mode)
      this.db.exec('COMMIT')
      return state
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  private change(owner: string, mode: Mode, a: Action, now: number, prepared?: Prepared) {
    const { active, houses, routes } = this.state(owner, mode)
    const missing = new Problem('Запись не найдена.', 404)
    switch (a.type) {
      case 'profile':
        if (mode !== 'gps') throw new Problem('Настройки рейтинга доступны только в режиме GPS.', 403)
        this.db
          .prepare('UPDATE players SET name=?,visible=? WHERE id=?')
          .run(a.name, Number(a.visible), owner)
        break
      case 'save': {
        if (routes.length >= 50) throw new Problem('В коллекции 50 маршрутов. Удали один из них.')
        this.db
          .prepare('INSERT INTO routes VALUES (?,?,?,?,?)')
          .run(randomUUID(), owner, mode, a.name, JSON.stringify(a.points))
        break
      }
      case 'remove':
        if (
          !this.db.prepare('DELETE FROM routes WHERE id=? AND owner=? AND mode=?').run(a.id, owner, mode)
            .changes
        )
          throw missing
        break
      case 'place': {
        checkPlot(houses, a.id, a.slot)
        this.db
          .prepare('UPDATE homes SET slot=? WHERE id=? AND owner=? AND mode=?')
          .run(a.slot, a.id, owner, mode)
        break
      }
      case 'custom':
      case 'draw': {
        if (active) return
        const origin = mode === 'demo' && prepared?.goal ? prepared.plan.path[0] : a.start
        const goal = a.type === 'draw' ? (prepared?.goal ?? choose(origin, a.level)) : null
        const route = a.type === 'custom' ? routes.find((r) => r.id === a.routeId) : null
        if (!goal && !route) throw missing
        const points = route?.points ?? [{ lat: goal!.lat, lon: goal!.lon }]
        const radius = Math.round(lengthFrom(origin, points))
        if (route && !prepared && !walk(origin, points)) throw new Problem(noPath)
        if (radius < 100) throw new Problem('Выбери маршрут длиной хотя бы 100 м.')
        this.db
          .prepare(
            'INSERT INTO runs (id,owner,mode,level,name,radius,created,start,points,plan) VALUES (?,?,?,?,?,?,?,?,?,?)',
          )
          .run(
            randomUUID(),
            owner,
            mode,
            a.type === 'draw' ? a.level : null,
            route?.name ?? goal!.name,
            radius,
            now,
            JSON.stringify(origin),
            JSON.stringify(points),
            prepared ? JSON.stringify(prepared.plan) : null,
          )
        break
      }
      case 'decline':
      case 'finish': {
        const status = a.type === 'finish' ? 'done' : 'declined'
        if (active?.id !== a.id) {
          const old = this.db
            .prepare('SELECT status FROM runs WHERE id=? AND owner=? AND mode=?')
            .get(a.id, owner, mode)
          if (!old) throw missing
          if (old.status === status) return
          throw new Problem('У этого задания уже есть результат.', 409)
        }
        let meters = 0,
          seconds = 0
        if (a.type === 'finish') {
          const metersPlanned = active.plan?.meters ?? active.radius
          const result =
            mode === 'demo'
              ? { meters: metersPlanned, seconds: Math.round(metersPlanned * 0.36) }
              : checkTrack(active, a.samples, now)
          meters = result.meters
          seconds = result.seconds
          if (active.level !== null) {
            this.db
              .prepare('INSERT INTO homes VALUES(?,?,?,?,?,NULL)')
              .run(randomUUID(), owner, mode, active.id, rewardKind())
          }
        }
        this.db
          .prepare(
            'UPDATE runs SET status=?,ended=?,meters=?,seconds=?,start=NULL,points=NULL,plan=NULL WHERE id=?',
          )
          .run(status, now, meters, seconds, active.id)
        break
      }
    }
  }
}
