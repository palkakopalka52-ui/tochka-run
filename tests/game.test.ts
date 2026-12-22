import { openSlots, plots } from '../town.ts'
import { candidates } from '../challenges.ts'
import { profileScore } from '../rewards.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, choose, retentionMs } from '../server/game.ts'
import {
  houseNames,
  distance,
  limits,
  center,
  ranked,
  monthKey,
  checkTrack,
  minimum,
} from '../shared.ts'
import type { Point, Active, Sample } from '../shared.ts'
const start = center,
  draw = { type: 'draw', level: 0, start } as const
const now = Date.parse('2026-12-20T08:00Z')
function setup() {
  const game = new Game(':memory:')
  const id = game.newPlayer(undefined, now)
  return { game, id, act: (action: unknown) => game.act(id, 'demo', action, now) }
}
function track(run: Active) {
  const samples: Sample[] = []
  let p = run.start,
    time = run.created
  for (const goal of run.points) {
    const n = Math.ceil(distance(p, goal) / 25)
    for (let i = 0; i < n; i++)
      samples.push({
        lat: p.lat + ((goal.lat - p.lat) * i) / n,
        lon: p.lon + ((goal.lon - p.lon) * i) / n,
        time: (time += 10000),
        accuracy: 4,
      })
    p = goal
  }
  samples.push({ ...p, time: time + 10000, accuracy: 4 })
  return samples
}
test('Радиусы и число доступных финишей из центра Ростова', () => {
  assert.equal(minimum, 500)
  assert.deepEqual(limits, [1000, 4000, 7000, Infinity])
  assert.deepEqual(
    limits.map((_, level) => candidates(start, level).length),
    [10, 35, 49, 52],
  )
})
test('SC-001: 1000 выдач соблюдают границы', () => {
  for (let i = 0; i < 1000; i++) {
    const d = distance(start, choose(start, i % 4))
    assert.ok(d >= minimum && d <= limits[i % 4])
  }
  assert.throws(() => choose({ lat: 47.33, lon: 39.55 }, 0), /нет/)
})
test('SC-002: повтор выдачи, отказ, конфликт исходов и изоляция профилей', () => {
  const { game, id, act } = setup(),
    old = act(draw).active!
  for (let i = 0; i < 100; i++) assert.deepEqual(act({ ...draw, level: 3 }).active, old)
  assert.equal(game.state(id, 'gps').active, null)
  assert.throws(() =>
    game.act(game.newPlayer(undefined, now), 'demo', { type: 'decline', id: old.id }, now),
  )
  for (let i = 0; i < 2; i++) act({ type: 'decline', id: old.id })
  const { history, houses } = game.state(id, 'demo')
  assert.equal(history.filter((r) => r.status === 'declined').length, 1)
  assert.equal(profileScore(history), -5)
  assert.equal(houses.length, 0)
  assert.equal(profileScore(game.state(id, 'gps').history), 0)
  assert.throws(() => act({ type: 'finish', id: old.id, samples: [] }))
  assert.notEqual(act(draw).active?.id, old.id)
})
test('GPS, скачок, низкая точность, неподвижность и порядок', () => {
  const { act } = setup(),
    a = act(draw).active!,
    samples = track(a)
  const checked = checkTrack(a, samples, now + 3600000)
  assert.ok(Math.abs(checked.meters - a.radius) <= 1)
  assert.throws(() =>
    checkTrack(
      a,
      samples.map((s) => ({ ...s, accuracy: 50 })),
      now + 3600000,
    ),
  )
  assert.throws(() =>
    checkTrack(
      a,
      samples.map((s) => ({ ...s, ...center })),
      now + 3600000,
    ),
  )
  assert.throws(() =>
    checkTrack(
      a,
      samples.map((s, i) => ({ ...s, time: now + i * 50 })),
      now + 3600000,
    ),
  )
  const p: Point = { lat: 47.24, lon: 39.77 }
  assert.throws(() => checkTrack({ ...a, points: [p, ...a.points] }, samples, now + 3600000))
})
test('SC-003: повторные дома из разных забегов сохраняются даже сверх числа участков', (t) => {
  const { act, game, id } = setup()
  t.mock.method(Math, 'random', () => 0)
  const finishes = new Map<string, string>()
  for (let i = 0; i < plots.length + 1; i++) {
    const a = act(draw).active!
    for (let j = 0; j < 2; j++) act({ type: 'finish', id: a.id, samples: [] })
    finishes.set(a.id, a.name)
  }
  const { houses: homes, history } = game.state(id, 'demo')
  assert.equal(homes.length, plots.length + 1)
  assert.equal(new Set(homes.map((h) => h.kind)).size, 1)
  assert.equal(new Set(homes.map((h) => h.id)).size, homes.length)
  assert.equal(new Set(homes.map((h) => h.runId)).size, homes.length)
  assert.equal(history.length, homes.length)
  assert.equal(profileScore(history), 10 * homes.length)
  for (const home of homes) {
    const run = history.find((r) => r.id === home.runId)
    assert.ok(run)
    assert.equal(run.name, finishes.get(home.runId))
  }
  const p = { type: 'place', id: homes[0].id, slot: 10 }
  assert.throws(() => act({ ...p, slot: 63 }), /закрыт/)
  act(p)
  assert.throws(() => act({ ...p, id: homes[1].id }))
  act({ ...p, slot: null })
  assert.ok(act({ ...p, id: homes[1].id }).houses.some((h) => h.slot === 10))
})
test('SC-004: граница месяца, согласие, номинации и ничья', () => {
  const { game, id, act } = setup()
  assert.equal(monthKey(Date.parse('2026-12-31T21:00Z')), '2027-01')
  assert.deepEqual(game.ranks(id, '2026-12'), [])
  const active = game.act(id, 'gps', draw, now).active!
  assert.throws(() => game.act(id, 'gps', { type: 'finish', id: active.id, samples: [] }, now))
  game.act(id, 'gps', { type: 'finish', id: active.id, samples: track(active) }, now + 3600000)
  assert.equal(game.ranks(id, '2026-12').length, 0)
  const profile = { type: 'profile', name: 'Аня', visible: true }
  assert.throws(() => act(profile), /только в режиме GPS/)
  assert.equal(game.state(id, 'gps').visible, false)
  game.act(id, 'gps', profile, now)
  const rows = game.ranks(id, '2026-12')
  assert.deepEqual(Object.keys(rows[0]).sort(), ['best', 'longest', 'me', 'name', 'runs', 'total'])
  assert.equal(rows[0].runs, 1)
  assert.equal(rows[0].best, active.radius)
  assert.equal(rows[0].longest, rows[0].total)
  assert.equal(game.ranks(id, '2027-01').length, 0)
  const r = rows[0],
    list = [r, { ...r, best: r.best - 1, total: r.total + 10 }, { ...r, runs: 3, total: r.total + 40 }]
  assert.deepEqual(
    ranked(list, 'longest').map((l) => l.rank),
    [1, 1, 1],
  )
  assert.deepEqual(
    ranked(list, 'best').map((l) => l.rank),
    [1, 1, 3],
  )
  assert.deepEqual(
    ranked(list, 'total').map((l) => l.rank),
    [1, 2, 3],
  )
  assert.deepEqual(
    ranked(list, 'runs').map((l) => l.rank),
    [1, 2, 2],
  )
  assert.throws(() => act({ ...profile, visible: false }), /только в режиме GPS/)
  assert.equal(game.ranks(id, '2026-12').length, 1)
  game.act(id, 'gps', { ...profile, visible: false }, now)
  assert.deepEqual(game.ranks(id, '2026-12'), [])
})
test('Удаление отзывает сессию, убирает оба режима и результаты из рейтинга только у владельца', () => {
  const { game, id } = setup(),
    other = game.newPlayer(undefined, now)
  for (const mode of ['demo', 'gps'] as const) {
    game.act(id, mode, { type: 'save', name: 'Парк', points: [start] }, now)
    const active = game.act(id, mode, draw, now).active!
    game.act(id, mode, { type: 'finish', id: active.id, samples: track(active) }, now + 3600000)
    game.act(id, mode, draw, now + 3600000)
  }
  game.act(id, 'gps', { type: 'profile', name: 'Аня', visible: true })
  assert.equal(game.ranks(other, '2026-12').length, 1)
  const untouched = game.state(other, 'demo')
  game.deletePlayer(id)
  assert.equal(game.touch(id), false)
  assert.equal(game.exists(id), false)
  assert.deepEqual(game.ranks(other, '2026-12'), [])
  for (const table of ['runs', 'homes', 'routes']) {
    assert.equal(game.db.prepare('SELECT 1 FROM ' + table + ' WHERE owner=?').get(id), undefined)
  }
  assert.deepEqual(game.state(other, 'demo'), untouched)
})
test('90 суток бездействия удаляют профиль, активное задание истекает независимо и без отказа', () => {
  assert.equal(retentionMs, 90 * 86400000)
  const game = new Game(':memory:'),
    stale = game.newPlayer('stale', now),
    live = game.newPlayer('live', now)
  for (const owner of [stale, live]) game.act(owner, 'gps', draw, now)
  const expires = now + retentionMs
  game.cleanup(expires - 1)
  assert.ok(game.exists(stale))
  assert.ok(game.state(live, 'gps').active)
  assert.ok(game.touch(live, expires - 1))
  assert.equal(game.touch(stale, expires), false)
  game.cleanup(expires)
  assert.equal(game.exists(stale), false)
  assert.equal(game.state(live, 'gps').active, null)
  assert.deepEqual(game.state(live, 'gps').history, [])
  assert.equal(game.state(live, 'demo').houses.length, 0)
  game.cleanup(expires + retentionMs - 1)
  assert.equal(game.exists(live), false)
})
test('свой маршрут можно удалить, награды и зачёта нет', () => {
  const { game, id } = setup()
  const send = (a: unknown) => game.act(id, 'gps', a, now)
  send({ type: 'profile', name: 'Ира', visible: true })
  const r = send({
    type: 'save',
    name: 'Парк',
    points: [
      { lat: 47.223, lon: 39.71 },
      { lat: 47.226, lon: 39.715 },
    ],
  }).routes[0]
  const custom = { type: 'custom', routeId: r.id, start }
  const cancelled = send(custom).active!
  assert.equal(profileScore(send({ type: 'decline', id: cancelled.id }).history), 0)
  const a = send(custom).active!
  assert.equal(send({ type: 'remove', id: r.id }).routes.length, 0)
  const state = game.act(id, 'gps', { type: 'finish', id: a.id, samples: track(a) }, now + 3600000)
  assert.equal(state.houses.length, 0)
  assert.equal(profileScore(state.history), 0)
  assert.equal(game.ranks(id, '2026-12').length, 0)
})

test('Рейтинг разделяет километры и радиус, старый месяц закрывается по времени финиша', () => {
  const game = new Game(':memory:')
  const owner = game.newPlayer(undefined, now)
  const midnight = Date.parse('2026-12-31T21:00Z')
  game.act(owner, 'gps', { type: 'profile', visible: true, name: 'Тест' }, midnight - 6000000)
  const totals = []
  for (let i = 0; i < 2; i++) {
    const t = midnight + (i - 1) * 3600000
    const run = game.act(owner, 'gps', draw, t).active!
    const data = track(run)
    const state = game.act(owner, 'gps', { type: 'finish', id: run.id, samples: data }, t + 3600000)
    totals.push(state.history[0].meters)
  }
  const [r] = game.ranks(owner, '2027-01')
  assert.equal(r.runs, 2)
  assert.equal(r.longest, Math.max(...totals))
  assert.equal(r.total, totals[0] + totals[1])
  assert.equal(game.ranks(owner, '2026-12').length, 0)
})

test('Каждый GPS-финиш даёт свой дом, чужой дом и шаблон недоступны', () => {
  const game = new Game(':memory:'),
    a = game.newPlayer(undefined, now),
    b = game.newPlayer(undefined, now)
  const route = game.act(
    a,
    'gps',
    { type: 'save', name: 'Парк', points: [{ lat: 47.2, lon: 39.7 }] },
    now,
  ).routes[0]
  assert.throws(() => game.act(b, 'gps', { type: 'custom', routeId: route.id, start }, now))
  assert.throws(() => game.act(b, 'gps', { type: 'remove', id: route.id }, now))
  for (let i = 0; i < houseNames.length + 1; i++) {
    const t = now + i * 4000000
    const run = game.act(a, 'gps', draw, t).active!
    const completed = game.act(
      a,
      'gps',
      { type: 'finish', id: run.id, samples: track(run) },
      t + 3600000,
    )
    assert.equal(completed.houses.length, i + 1)
    assert.equal(completed.houses[0].runId, run.id)
    assert.equal(profileScore(completed.history), 10 * (i + 1))
    const id = completed.houses[0].id
    assert.throws(() => game.act(b, 'gps', { type: 'place', id, slot: 0 }, t + 3600000))
    if (i < houseNames.length)
      game.act(
        a,
        'gps',
        {
          type: 'place',
          id,
          slot: openSlots(completed.houses.flatMap((h) => (h.slot === null ? [] : [h.slot])))[0],
        },
        t + 3600000,
      )
  }
  assert.equal(game.state(a, 'gps').houses.filter((h) => h.slot === null).length, 1)
  const closed = game.db
    .prepare("SELECT start,points FROM runs WHERE mode='gps' AND status='done'")
    .all()
  assert.equal(closed.length, houseNames.length + 1)
  assert.ok(closed.every((r) => r.start === null && r.points === null))
})

test('Демо начисляет длину по дорожкам, сохраняя дальность первоначальной точки', () => {
  const { act } = setup()
  const a = act(draw).active!
  assert.ok(a.plan && a.plan.path.length > 2)
  const state = act({ type: 'finish', id: a.id, samples: [] })
  const result = state.history.find((r) => r.id === a.id)
  assert.ok(result)
  assert.equal(result.radius, a.radius)
  assert.equal(result.meters, a.plan.meters)
  assert.equal(result.seconds, Math.round(result.meters * 0.36))
  assert.ok(!('plan' in result))
})
