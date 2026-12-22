import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profileScore, rarity, rewardKind, scoreChange } from '../rewards.ts'
import { houseNames } from '../shared.ts'
import type { Result } from '../shared.ts'

test('Все 24 вида доступны, шансы групп 65%, 25% и 10%, внутри группы шансы равны', () => {
  // 2,400 equal intervals cover the exact per-kind probabilities for all three groups.
  const counts = houseNames.map(() => 0)
  for (let i = 0; i < 2400; i++) {
    const kind = rewardKind(() => (i + 0.5) / 2400)
    assert.ok(houseNames[kind])
    counts[kind]++
  }
  const group = (name: string) => counts.filter((_, kind) => rarity(kind) === name)
  assert.deepEqual(group('Обычная'), Array(10).fill(156))
  assert.deepEqual(group('Редкая'), Array(8).fill(75))
  assert.deepEqual(group('Уникальная'), Array(6).fill(40))
})

test('Границы редкости и крайние значения генератора', () => {
  assert.equal(
    rewardKind(() => 0),
    0,
  )
  assert.equal(rarity(rewardKind(() => 0.64999)), 'Обычная')
  assert.equal(rarity(rewardKind(() => 0.65)), 'Редкая')
  assert.equal(rarity(rewardKind(() => 0.89999)), 'Редкая')
  assert.equal(rarity(rewardKind(() => 0.9)), 'Уникальная')
  assert.equal(
    rewardKind(() => 1 - Number.EPSILON),
    23,
  )
})

test('Очки зависят от сложности случайной цели, свои маршруты не влияют на счёт', () => {
  for (const [level, points] of [10, 20, 35, 50].entries()) {
    assert.equal(scoreChange({ level, status: 'done' }), points)
    assert.equal(scoreChange({ level, status: 'declined' }), -5)
  }
  assert.equal(scoreChange({ level: null, status: 'done' }), 0)
  assert.equal(scoreChange({ level: null, status: 'declined' }), 0)
})

test('Счёт восстанавливается из прежней истории и может уходить в минус', () => {
  const history: Result[] = []
  assert.equal(profileScore(history), 0)
  const run = { name: 'Парк', radius: 800, created: 0, ended: 1, meters: 0, seconds: 0 }
  history.push({ ...run, id: 'a', level: 0, status: 'declined' })
  history.push({ ...run, id: 'b', level: 3, status: 'declined' })
  assert.equal(profileScore(history), -10)
  history.push({ ...run, id: 'c', level: null, status: 'done' })
  history.push({ ...run, id: 'd', level: 2, status: 'done' })
  assert.equal(profileScore(history), 25)
})
