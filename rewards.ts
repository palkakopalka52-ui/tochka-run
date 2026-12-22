import type { Result } from './shared.ts'

// Keep the original kind IDs so existing homes retain their names and sprites.
const groups = [
  { label: 'Обычная', percent: 65, kinds: [0, 1, 2, 4, 5, 7, 8, 10, 14, 20] },
  { label: 'Редкая', percent: 25, kinds: [3, 6, 11, 13, 15, 17, 19, 21] },
  { label: 'Уникальная', percent: 10, kinds: [9, 12, 16, 18, 22, 23] },
]

export function rewardKind(random = Math.random) {
  // Split each group's interval evenly among its kinds, with replacement.
  let roll = random() * 100
  for (const { kinds, percent } of groups) {
    if (roll < percent) return kinds[Math.floor((roll * kinds.length) / percent)]
    roll -= percent
  }
  throw new RangeError('Ожидалось случайное число от 0 до 1, не включая 1.')
}

export function rarity(kind: number) {
  return groups.find((group) => group.kinds.includes(kind))?.label ?? 'Обычная'
}

const finishPoints = [10, 20, 35, 50]

export function scoreChange(run: Pick<Result, 'level' | 'status'>) {
  if (run.level === null) return 0
  return run.status === 'declined' ? -5 : (finishPoints[run.level] ?? 0)
}

export function profileScore(history: Result[]) {
  return history.reduce((score, run) => score + scoreChange(run), 0)
}
