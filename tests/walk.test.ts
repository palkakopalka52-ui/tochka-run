import { test } from 'node:test'
import assert from 'node:assert/strict'
import { walk } from '../server/walk.ts'
import { createRouter } from '../walk-core.ts'
import { center, distance, lengthFrom } from '../shared.ts'
import places from '../data/places.json' with { type: 'json' }

test('Каталог достижим из центра по сети. Длина отражает только пройденные рёбра', () => {
  for (const place of places) {
    const result = walk(center, [place])
    assert.ok(result, place.name)
    const { path, meters, ends } = result
    assert.ok(distance(path[0], center) < 40.1)
    assert.ok(distance(path.at(-1)!, place) < 1)
    assert.deepEqual(ends, [meters])
    assert.ok(walk(place, [center]), place.name)
    assert.ok(meters > 0)
    assert.equal(meters, Math.round(lengthFrom(path[0], path)))
  }
})

test('Ориентиры посещаются в заданном порядке с возвратом в исходную точку', () => {
  const targets = [places[17], places[9], places[32], center]
  const route = walk(center, targets)
  assert.ok(route)
  let index = 0
  for (const [j, target] of targets.entries()) {
    index = route.path.findIndex((p, i) => i > index && distance(p, target) < 40.1)
    assert.notEqual(index, -1)
    assert.equal(route.ends[j], walk(center, targets.slice(0, j + 1))?.meters)
  }
  assert.ok(
    walk(
      center,
      Array.from({ length: 12 }, (_, i) => targets[i % 4]),
    ),
  )
})

test('Оба перехода через Дон проходят по узлам тротуаров мостов', () => {
  const leftBank = places.find((p) => p.name === 'Парк «Левобережье»')!
  const east = walk(center, [leftBank])!
  // Ворошиловский мост, OSM way 556029059.
  const index = east.path.findIndex((p) => p.lat === 47.2154953 && p.lon === 39.7221363)
  assert.ok(index >= 0)
  assert.deepEqual(east.path[index + 1], { lat: 47.2119643, lon: 39.7237768 })
  assert.ok(east.meters > distance(center, leftBank) + 500)
  // Темерницкий мост, OSM way 719981403.
  const west = walk({ lat: 47.2141201, lon: 39.6989904 }, [{ lat: 47.2083333, lon: 39.7038962 }])!
  assert.ok(west.path.some((p) => p.lat === 47.2110055 && p.lon === 39.7017983))
  assert.ok(west.meters > 700 && west.meters < 800)
})

test('Две линии без общего узла не соединены. Один участок проходится только в допустимом направлении', () => {
  const router = createRouter([
    [472200000, 397100000, 472200000, 397200000, 472150000, 397150000, 472250000, 397150000],
    [0, 1, 100, 0, 2, 3, 100, 100],
  ])
  const a = { lat: 47.22, lon: 39.711 },
    b = { lat: 47.22, lon: 39.719 }
  const along = router(a, [b])
  assert.equal(along?.meters, Math.round(distance(a, b)))
  assert.equal(router(b, [a]), null)
  assert.equal(router(a, [{ lat: 47.224, lon: 39.715 }]), null)
})

test('Пешеходная дорожка предпочтительнее короткой дороги, штраф не увеличивает длину', () => {
  const router = createRouter([
    [472200000, 397100000, 472200000, 397200000, 472210000, 397150000],
    [0, 1, 170, 170, 0, 2, 100, 100, 2, 1, 100, 100],
  ])
  const start = { lat: 47.22, lon: 39.71 }
  const end = { lat: 47.22, lon: 39.72 }
  const via = { lat: 47.221, lon: 39.715 }
  const route = router(start, [end])!
  assert.deepEqual(route.path, [start, via, end])
  assert.equal(route.meters, Math.round(lengthFrom(start, [via, end])))
})

test('Нет подмены прямой линией без связного пути или при ошибочных входных данных', () => {
  assert.equal(walk(center, []), null)
  assert.equal(walk(center, Array(13).fill(center)), null)
  assert.equal(walk(center, [{ lat: NaN, lon: 39.7 }]), null)
  assert.equal(walk({ lat: 55.74, lon: 37.62 }, [center]), null)
  assert.equal(walk(center, [center]), null)
  const water = { lat: 47.2126, lon: 39.7165 }
  assert.equal(walk(center, [water]), null)
  assert.equal(walk(center, [places[9], water, places[4]]), null)
})
