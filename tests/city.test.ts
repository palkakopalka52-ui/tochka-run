import test from 'node:test'
import assert from 'node:assert/strict'
import { openSlots, plots } from '../town.ts'

test('Город растёт только на свободные соседние участки', () => {
  assert.deepEqual(openSlots([]), [5, 6, 9, 10])
  assert.deepEqual(openSlots([5]), [0, 1, 2, 4, 6, 8, 9, 10])
  const demo = openSlots([5, 6, 9])
  assert.deepEqual(demo, [0, 1, 2, 3, 4, 7, 8, 10, 11, 12, 13, 14])
  const expanded = openSlots([0, 5, 6, 9])
  assert(expanded.some((slot) => slot >= 16))
  assert(!expanded.includes(0))
  assert.deepEqual(openSlots([5, 5, 6, 9]), demo)
})

test('У города 64 разных участка, все доступны по мере роста', () => {
  assert.equal(plots.length, 64)
  assert.equal(new Set(plots.map((p) => p.row * 8 + p.col)).size, 64)
  const taken: number[] = []
  while (taken.length < 64) {
    const free = openSlots(taken)
    assert(free.length > 0)
    assert(free.every((i) => !taken.includes(i)))
    taken.push(free[0])
  }
  assert.deepEqual(openSlots(taken), [])
  const corner = plots.findIndex((p) => p.row === 0 && p.col === 0)
  assert.equal(openSlots([corner]).length, 3)
})
