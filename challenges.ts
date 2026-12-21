import places from './data/places.json' with { type: 'json' }
import { distance, houseNames, limits, minimum, Problem } from './shared.ts'
import type { Point } from './shared.ts'
import { openSlots } from './town.ts'
import type { House } from './shared.ts'

export const noPath = 'Путь по улицам не найден. Выбери точку ближе к тротуару или дорожке.'
export function candidates(start: Point, level: number) {
  const pool = places.filter((p) => {
    const d = distance(start, p)
    return d >= minimum && d <= limits[level]
  })
  if (!pool.length) throw new Problem('В этом радиусе нет подходящих точек. Попробуй увеличить его.')
  return pool
}
export function checkPlot(houses: House[], id: string, slot: number | null) {
  const house = houses.find((h) => h.id === id)
  if (!house) throw new Problem('Запись не найдена.', 404)
  if (slot === null || slot === house.slot) return
  const occupied = houses.flatMap((h) => (h.slot === null ? [] : [h.slot]))
  if (occupied.includes(slot)) throw new Problem('Участок уже занят.', 409)
  if (!openSlots(occupied).includes(slot))
    throw new Problem('Этот участок пока закрыт. Поставь дом ближе к кварталу.')
}
export function kinds(houses: House[]) {
  const all = houseNames.map((_, i) => i)
  const owned = new Set(houses.map((h) => h.kind))
  const left = all.filter((i) => !owned.has(i))
  return left.length ? left : all
}
