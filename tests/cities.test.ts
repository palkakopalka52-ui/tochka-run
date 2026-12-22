import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cities, nearestCity, rostov, searchCities } from '../cities.ts'
import { center } from '../shared.ts'

test('Города различаются по названию и региону, включая восстановленные и новые записи', () => {
  const keys = new Set(cities.map((c) => c.name + '/' + c.region))
  assert.equal(keys.size, cities.length)
  assert.ok(cities.length >= 1141)
  for (const { name, region, lat, lon } of cities) {
    assert.ok(name.trim() && region.trim())
    assert.ok(lat >= 40 && lat <= 72 && Math.abs(lon) >= 19 && Math.abs(lon) <= 180)
  }
  for (const name of ['Дмитров', 'Урус-Мартан', 'Алупка', 'Бугры', 'Ойсхара', 'Новоселье', 'Пушкин']) {
    assert.equal(searchCities(name)[0].name, name)
  }
})

test('Поиск сохраняет порядок по населению, различает регионы и понимает е вместо ё', () => {
  assert.deepEqual(
    searchCities(' ')
      .slice(0, 3)
      .map((c) => c.name),
    ['Москва', 'Санкт-Петербург', 'Новосибирск'],
  )
  assert.equal(searchCities('  КОРОЛЕВ  ')[0].name, 'Королёв')
  assert.equal(searchCities('ростов на дону')[0], rostov)
  assert.deepEqual(
    searchCities('Ростов').map((c) => c.name),
    ['Ростов-на-Дону', 'Ростов Великий'],
  )
  assert.equal(searchCities('Татарстан')[0].name, 'Казань')
  assert.equal(searchCities('ростов ярОслав')[0].name, 'Ростов Великий')
  assert.equal(searchCities('Киров, Калужская')[0].region, 'Калужская область')
  assert.deepEqual(searchCities('несуществующий город'), [])
})

test('Ближайший город определяется по расстоянию и сохраняет исходный старт Ростова', () => {
  assert.deepEqual({ lat: rostov.lat, lon: rostov.lon }, center)
  assert.equal(nearestCity(center), rostov)
  assert.equal(nearestCity({ lat: 55.75, lon: 37.61 }).name, 'Москва')
  assert.equal(nearestCity({ lat: 59.94, lon: 30.32 }).name, 'Санкт-Петербург')
  assert.equal(nearestCity({ lat: 43.12, lon: 131.88 }).name, 'Владивосток')
})
