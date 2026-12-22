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
test('Приблизительные замеры работают только локально и требуют подтверждения финиша', () => {
  for (const accuracy of [0, 36, 80, 100]) {
    const path = clean.slice(0, 19).map((s) => ({ ...s, accuracy }))
    path.push(sample(560, 190, accuracy))
    assert.throws(() => checkTrack(run, path, now, 'local'), /повторного замера/)
    path.push(sample(560, 191, accuracy))
    assert.throws(() => checkTrack(run, path, now, 'local'), /повторного замера/)
    path.push(sample(560, 193, accuracy))
    assert.deepEqual(checkTrack(run, path, now, 'local'), { meters: 560, seconds: 193 })
    assert.throws(() => checkTrack(run, path, now), /35 м/)
  }
  assert.deepEqual(checkTrack(run, clean, now, 'local'), checkTrack(run, clean, now))
})

test('Слабый сигнал не засчитывает прыжки, дрожание на месте и одиночное попадание в цель', () => {
  for (const accuracy of [0, 80, 100]) {
    const path = clean.map((s) => ({ ...s, accuracy }))
    const idle = path.map((s, i) => ({ ...s, ...pos(i % 2 ? 30 : 0) }))
    const start = idle.reduce((p, s) => measure(run, p, s, 'local'), newTrack())
    assert.equal(start.meters, 0)
    assert.equal(measure(run, start, sample(190, 203, accuracy), 'local').count, idle.length)
    const single = path.slice(0, -1)
    for (const tail of [
      [sample(580, 209, accuracy)],
      [sample(540, 193, accuracy), sample(590, 199, accuracy)],
    ]) {
      assert.throws(() => checkTrack(run, [...single, ...tail], now, 'local'), /повторного замера/)
    }
  }
  for (const accuracy of [101, -1, Infinity, NaN]) {
    assert.equal(measure(run, newTrack(), sample(0, 0, accuracy), 'local').count, 0)
  }
})

test('Геолокация уточняет старт, выбирает лучший замер в городе и выключает подписку', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let watches = 0,
    cleared = 0
  let emit: (s: Sample) => void = () => assert.fail('Нет подписки')
  let fail: (code: number) => void = () => assert.fail('Нет подписки')
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition(
        onPosition: PositionCallback,
        error: PositionErrorCallback,
        options: PositionOptions,
      ) {
        assert.equal(options.maximumAge, 0)
        assert.equal(options.enableHighAccuracy, true)
        emit = (s) =>
          onPosition({
            coords: { latitude: s.lat, longitude: s.lon, accuracy: s.accuracy },
            timestamp: s.time,
          } as GeolocationPosition)
        fail = (code) => error({ code } as GeolocationPositionError)
        return watches++
      },
      clearWatch(id: number) {
        assert.equal(id, cleared++)
      },
    },
  })
  t.after(() => {
    Reflect.deleteProperty(navigator, 'geolocation')
  })
  const updates: string[] = []
  const precise = locate(false, 'ranked', (message) => updates.push(message))
  emit(sample(0, 1, 0))
  emit(sample(10, 2, 80))
  emit(sample(20, 3, 35))
  assert.deepEqual((await precise).point, pos(20))
  assert.match(updates[0], /неизвестна/)
  assert.match(updates[1], /±80 м/)
  assert.equal(cleared, 1)
  emit(sample(0, 5, 65))
  assert.equal(updates.length, 2)

  const rough = locate(false, 'local')
  emit(sample(0, 0, 0))
  emit(sample(10, 1, 72))
  emit(sample(20, 2, 85))
  emit({ ...sample(0, 3, 2), lat: 99 })
  t.mock.timers.tick(6500)
  const best = await rough
  assert.deepEqual(best.point, pos(10))
  assert.equal(best.accuracy, 72)
  const unknown = locate(false, 'local')
  emit(sample(0, 1, 0))
  t.mock.timers.tick(6500)
  assert.equal((await unknown).accuracy, 0)

  const ranked = locate()
  emit(sample(0, 1, 65))
  t.mock.timers.tick(6500)
  await assert.rejects(ranked, /±65 м.*35 м/)
  const coarse = locate(false, 'local')
  emit(sample(0, 1, 800))
  t.mock.timers.tick(6500)
  const preview = await coarse
  assert.equal(preview.previewOnly, true)
  assert.equal(preview.accuracy, 800)
  assert.equal(best.previewOnly, false)
  const outside = locate(false, 'local')
  emit({ ...sample(0, 1), lat: 55.75, lon: 37.62 })
  assert.deepEqual((await outside).point, { lat: 55.75, lon: 37.62 })
  const invalid = locate(false, 'local')
  emit({ ...sample(0, 1), lat: 91 })
  t.mock.timers.tick(6500)
  await assert.rejects(invalid, /Координаты/)

  const denied = locate(false, 'local')
  emit(sample(0, 1, 80))
  fail(1)
  await assert.rejects(denied, /Разреши доступ/)
  const timeout = locate()
  t.mock.timers.tick(25000)
  await assert.rejects(timeout, /Не дождались/)
  const controller = new AbortController()
  const cancel = locate(false, 'local', undefined, controller.signal)
  controller.abort()
  await assert.rejects(cancel, { name: 'AbortError' })
  assert.equal(watches, cleared)
})
