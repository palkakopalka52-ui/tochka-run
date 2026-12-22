import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PbfWriter } from 'pbf'
import { corridor, footCost, regionalDraw, regionalRoute } from '../regional.ts'
import { distance } from '../shared.ts'

// One synthetic vector tile with a bent street and a park at its far end.
// The same coordinates are used to verify both random and custom destinations.
function tileFixture() {
  const tile = new PbfWriter()
  function layer(name: string, kind: string, label: string, type: number, geometry: number[]) {
    const layer = new PbfWriter()
    layer.writeVarintField(15, 2)
    layer.writeStringField(1, name)
    layer.writeVarintField(5, 4096)
    for (const key of ['class', 'name']) layer.writeStringField(3, key)
    for (const text of [kind, label]) {
      const value = new PbfWriter()
      value.writeStringField(1, text)
      layer.writeBytesField(4, value.finish())
    }
    const feature = new PbfWriter()
    feature.writePackedVarint(2, [0, 0, 1, 1])
    feature.writeVarintField(3, type)
    feature.writePackedVarint(4, geometry)
    layer.writeBytesField(2, feature.finish())
    tile.writeBytesField(3, layer.finish())
  }
  layer('transportation', 'minor', 'Улица', 2, [9, 100, 4000, 26, 500, 0, 2800, 599, 2800, 600])
  layer('poi', 'park', 'Тестовый парк', 1, [9, 6200, 4000])
  return new Uint8Array(tile.finish())
}
function position(pixel: number) {
  const x = (9904 + pixel / 4096) / 2 ** 14,
    y = (5121 + 2000 / 4096) / 2 ** 14
  return { lon: x * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI }
}
const start = position(300),
  end = position(3100)
test('Маршрут проходит по изгибу улицы. Сервис получает только номера фрагментов карты', async (t) => {
  const base = 'https://tiles.openfreemap.org/planet'
  let active = 0,
    maximum = 0
  const seen = new Set<string>()
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.body, undefined)
    assert.equal(options.referrerPolicy, 'strict-origin')
    if (url === base) return Response.json({ tiles: [base + '/test/{z}/{x}/{y}.pbf'] })
    assert.match(url, /^https:\/\/tiles\.openfreemap\.org\/planet\/test\/14\/\d+\/\d+\.pbf$/)
    assert.ok(!seen.has(url))
    seen.add(url)
    maximum = Math.max(maximum, ++active)
    await new Promise((resolve) => setImmediate(resolve))
    active--
    return new Response(url.endsWith('/9904/5121.pbf') ? tileFixture() : new Uint8Array())
  })
  const { goal, plan } = await regionalDraw(start, 0)
  assert.match(goal.name, /Тестовый парк/)
  assert.ok(distance(goal, end) < 1)
  assert.ok(distance(start, goal) >= 500 && distance(start, goal) <= 1000)
  assert.ok(plan.meters > distance(start, end) + 10)
  assert.ok(plan.path.length >= 3)
  const custom = await regionalRoute(start, [end], true)
  assert.equal(custom?.meters, plan.meters)
  assert.ok(seen.size >= 9 && maximum <= 4)
  const distant = { ...start, lat: start.lat - 0.002 }
  assert.equal(await regionalRoute(distant, [end]), null)
  await assert.rejects(regionalDraw(distant, 0), /Нет доступного пути/)
  const simulation = await regionalDraw(distant, 0, true)
  assert.ok(distance(distant, simulation.plan.path[0]) > 95)
  assert.ok(distance(simulation.plan.path[0], simulation.goal) <= 1000)
  // Only the start changes. The same park is now just over 1 km away.
  const farther = position(50)
  assert.ok(distance(farther, end) > 1000)
  await assert.rejects(regionalDraw(farther, 0), /Нет доступного пути/)
  const medium = await regionalDraw(farther, 1)
  assert.ok(distance(medium.goal, end) < 1)
  assert.ok(distance(farther, medium.goal) <= 4000)
})
test('Маршруты исключают закрытые участки, магистрали и проезды к гаражам', () => {
  assert.equal(footCost({ class: 'motorway' }), 0)
  assert.equal(footCost({ class: 'service', service: 'driveway' }), 0)
  assert.equal(footCost({ class: 'minor', foot: 'no' }), 0)
  for (const access of ['no', 'private', 'customers', 'permit', 'destination'])
    assert.equal(footCost({ class: 'minor', access }), 0)
  assert.ok(footCost({ class: 'path', subclass: 'footway' }) < footCost({ class: 'tertiary' }))
})
test('Слишком далёкие или повреждённые точки отклоняются до запросов карты', () => {
  assert.throws(() => corridor(start, [{ ...end, lat: NaN }]), /Проверь точки/)
  assert.throws(() => corridor(start, Array(13).fill(end)), /Проверь точки/)
  assert.throws(() => corridor(start, [{ ...end, lon: 100 }]), /ближе/)
})
