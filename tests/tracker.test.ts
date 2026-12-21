import { test } from 'node:test'
import assert from 'node:assert/strict'
import { center, checkTrack, measure, newTrack } from '../shared.ts'
import type { Active, Sample } from '../shared.ts'
import { locate } from '../src/useTracker.ts'

const t0 = 1797740000000
function pos(m: number) {
  return { ...center, lat: center.lat + m / 111195 }
}
function sample(m: number, sec: number, accuracy = 4): Sample {
  return { ...pos(m), accuracy, time: t0 + sec * 1000 }
}
const run: Active = {
  id: 'run',
  level: 0,
  name: 'Финиш',
  radius: 600,
  created: t0,
  start: center,
  points: [pos(600)],
}
const clean = Array.from({ length: 21 }, (_, i) => sample(30 * i, 10 * i))
const now = t0 + 500000

test('При одиночном сбое GPS расчёты на экране и на финише совпадают', () => {
  const noisy = [...clean]
  noisy[2] = sample(300, 20, 45)
  noisy[8] = sample(830, 80)
  const metrics = noisy.reduce((p, s) => measure(run, p, s), newTrack())
  assert.equal(metrics.count, clean.length - 2)
  assert.equal(metrics.next, 1)
  assert.equal(Math.round(metrics.meters), 600)
  assert.deepEqual(checkTrack(run, noisy, now), { meters: 600, seconds: 200 })
  assert.throws(() => checkTrack(run, noisy.slice(0, 8), now), /финишу/)
})
test('Разброс в пределах точности и неверное время не дают километры', () => {
  const idle = clean.map((_, i) => sample(i % 2 ? 10 : 0, i, 15))
  assert.equal(idle.reduce((p, s) => measure(run, p, s), newTrack()).meters, 0)
  assert.throws(() => checkTrack(run, [...clean, sample(600, 180)], now))
  assert.throws(() => checkTrack(run, clean, t0 + 50_000), /время/)
  assert.throws(() => checkTrack(run, clean.slice(3), now), /старт/)
})
test('При возобновлении рядом с местом потери сигнала разрыв не начисляет метры', () => {
  const reconnect = clean.map((s, i) => ({ ...s, time: s.time + (i < 6 ? 0 : 120000) }))
  assert.deepEqual(checkTrack(run, reconnect, now), { meters: 570, seconds: 320 })
  const far = reconnect.filter((_, i) => i !== 6)
  assert.throws(() => checkTrack(run, far, now), /последн/)
  const recover = [...far.slice(0, 7), sample(150, 195), ...reconnect.slice(8)]
  assert.deepEqual(checkTrack(run, recover, now), { meters: 600, seconds: 320 })
})
test('После выпадения GPS во время паузы нельзя пропустить промежуточную цель', () => {
  const route = { ...run, points: [{ ...pos(230), lon: center.lon + 0.004 }, ...run.points] }
  const interrupted = clean.map((s, i) => ({ ...s, time: s.time + (i < 9 ? 0 : 120000) }))
  assert.throws(() => checkTrack(route, interrupted, now), /порядку/)
  const before = measure(run, newTrack(), sample(0, 0, 35))
  assert.equal(before.count, 1)
  assert.equal(measure(run, before, sample(60, 90)).count, 2)
  assert.equal(measure(run, before, sample(60, 91)).count, 1)
})
test('Получение старта запрашивает точное положение и возвращает только координаты', async () => {
  let result = sample(0, 1)
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition(
        onPosition: PositionCallback,
        _error: PositionErrorCallback,
        options: PositionOptions,
      ) {
        assert.equal(options.maximumAge, 0)
        assert.equal(options.enableHighAccuracy, true)
        onPosition({
          coords: { latitude: result.lat, longitude: result.lon, accuracy: result.accuracy },
          timestamp: result.time,
        } as GeolocationPosition)
      },
    },
  })
  try {
    assert.deepEqual(await locate(), center)
    result = sample(0, 1, 65)
    await assert.rejects(locate(), /точност/)
    result = sample(20000, 1)
    await assert.rejects(locate(), /Ростов/)
  } finally {
    Reflect.deleteProperty(navigator, 'geolocation')
  }
})
