import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Game, previewRoute } from '../server/game.ts'
import { center, distance } from '../shared.ts'
import type { Point } from '../shared.ts'

// Synthetic city blocks. No test calls the public tile service.
const start = { lat: 55.78, lon: 49.12 }
const end = { lat: 55.786, lon: 49.12 }
const plan = {
  path: [start, { lat: 55.783, lon: 49.123 }, end],
  stops: [end],
  meters: 765,
  ends: [765],
}
const destination = { plan, goal: { ...end, name: 'Парк' } }
const draw = { type: 'draw', start, level: 0 }
const planner = {
  regionalDraw: async () => destination,
  regionalRoute: async () => plan,
}

test('Две выдачи вне Ростова используют один расчёт, повторный финиш даёт один дом', async () => {
  let draws = 0
  const game = new Game(':memory:', {
    ...planner,
    async regionalDraw(origin, level) {
      draws++
      assert.deepEqual(origin, start)
      assert.equal(level, 0)
      return destination
    },
  })
  const owner = game.newPlayer()
  const act = (input: unknown) => game.actAsync(owner, 'demo', input)
  const forged = { ...draw, goal: center, plan: { meters: 100000 } }
  const [a, b] = await Promise.all([act(forged), act(draw)])
  const run = a.active!
  assert.deepEqual(run, b.active)
  assert.deepEqual(run, (await act(draw)).active)
  assert.equal(draws, 1)
  assert.deepEqual(run.plan, plan)
  assert.deepEqual(run.start, start)
  assert.deepEqual(run.points, [end])
  assert.equal(run.radius, Math.round(distance(start, end)))
  assert.equal(game.state(owner, 'gps').active, null)
  const finish = { type: 'finish', id: run.id, samples: [] }
  await Promise.all([act(finish), act(finish)])
  const state = game.state(owner, 'demo')
  assert.equal(state.houses.length, 1)
  assert.equal(state.history.length, 1)
  assert.equal(state.history[0].meters, plan.meters)
  assert.ok(!('plan' in state.history[0]))
  const row = game.db.prepare('SELECT start,points,plan FROM runs WHERE id=?').get(run.id)!
  assert.deepEqual(Object.values(row), [null, null, null])
})

test('За пределами Ростова GPS требует трек и проверяет фактическую дистанцию', async () => {
  const game = new Game(':memory:', planner)
  const owner = game.newPlayer()
  const run = (await game.actAsync(owner, 'gps', draw)).active!
  const finish = { type: 'finish', id: run.id, samples: [] }
  await assert.rejects(game.actAsync(owner, 'gps', finish), /измерений GPS/)
  assert.equal(game.state(owner, 'gps').houses.length, 0)
  const samples = Array.from({ length: 11 }, (_, i) => ({
    lat: start.lat + ((end.lat - start.lat) * i) / 10,
    lon: start.lon,
    accuracy: 3,
    time: run.created + i * 20_000,
  }))
  const state = await game.actAsync(owner, 'gps', { ...finish, samples }, run.created + 200_000)
  assert.equal(state.houses.length, 1)
  assert.equal(state.history[0].meters, run.radius)
  assert.notEqual(state.history[0].meters, plan.meters)
})

test('Предпросмотр и выбор своего маршрута проверяют координаты, владельца и режим', async () => {
  const calls: boolean[] = []
  const routes = {
    ...planner,
    async regionalRoute(origin: Point, points: Point[], editor = false) {
      assert.deepEqual(origin, start)
      assert.deepEqual(points, [end])
      calls.push(editor)
      return plan
    },
  }
  const game = new Game(':memory:', routes)
  const owner = game.newPlayer()
  const input = { start, points: [end] }
  await assert.rejects(previewRoute({ ...input, start: { lat: 400, lon: 0 } }, routes), { status: 400 })
  await assert.rejects(previewRoute({ ...input, plan }, routes), { status: 400 })
  assert.deepEqual(await previewRoute(input, routes), plan)
  const save = { type: 'save', name: 'Мой парк', points: [end] }
  const saved = (await game.actAsync(owner, 'demo', save)).routes[0]
  const custom = { type: 'custom', routeId: saved.id, start }
  await assert.rejects(game.actAsync(game.newPlayer(), 'demo', custom), { status: 404 })
  await assert.rejects(game.actAsync(owner, 'gps', custom), { status: 404 })
  const run = (await game.actAsync(owner, 'demo', custom)).active!
  assert.deepEqual(calls, [true, false])
  assert.equal(run.name, save.name)
  assert.deepEqual(run.plan, plan)
  const state = await game.actAsync(owner, 'demo', { type: 'decline', id: run.id })
  assert.equal(state.active, null)
  assert.equal(state.houses.length, 0)
  assert.equal(game.db.prepare('SELECT plan FROM runs WHERE id=?').get(run.id)?.plan, null)
})

test('Удаление маршрута или профиля во время расчёта отменяет создание задания', async () => {
  const game = new Game(':memory:', planner)
  const owner = game.newPlayer()
  const saved = game.act(owner, 'gps', { type: 'save', name: 'Парк', points: [end] }).routes[0]
  const pending = game.actAsync(owner, 'gps', { type: 'custom', routeId: saved.id, start })
  game.act(owner, 'gps', { type: 'remove', id: saved.id })
  await assert.rejects(pending, { status: 404 })
  const another = game.actAsync(owner, 'gps', draw)
  game.deletePlayer(owner)
  await assert.rejects(another, { status: 403 })
  assert.equal(game.db.prepare('SELECT 1 FROM runs').get(), undefined)
})

test('Сбой не блокирует повторную выдачу, готовый расчёт не заменяет другое активное задание', async () => {
  let attempts = 0
  const game = new Game(':memory:', {
    ...planner,
    async regionalDraw() {
      if (++attempts === 1) throw Error('Нет сети')
      return destination
    },
  })
  const owner = game.newPlayer()
  await assert.rejects(game.actAsync(owner, 'demo', draw), /Нет сети/)
  assert.equal(game.state(owner, 'demo').active, null)
  const pending = game.actAsync(owner, 'demo', draw)
  // Another writer committed a local run while this request awaited its tiles.
  const origin = { lat: center.lat + 0.00001, lon: center.lon }
  const current = game.act(owner, 'demo', { ...draw, start: origin }).active
  assert.deepEqual(current?.start, origin)
  assert.deepEqual((await pending).active, current)
  assert.equal(game.db.prepare('SELECT count(*) AS n FROM runs').get()?.n, 1)
})

test('Миграция сохраняет ростовское задание, после перезапуска другой город не требует сети', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tochka-cities-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'game.sqlite')
  const old = new Game(path, planner)
  const owner = old.newPlayer()
  const local = old.act(owner, 'demo', { ...draw, start: center }).active
  old.db.exec('ALTER TABLE runs DROP COLUMN plan')
  old.db.close()
  const game = new Game(path, planner)
  assert.deepEqual(game.state(owner, 'demo').active, local)
  const run = (await game.actAsync(owner, 'gps', draw)).active
  game.db.close()
  const reopened = new Game(path, planner)
  assert.deepEqual(reopened.state(owner, 'gps').active, run)
  reopened.db.close()
})
