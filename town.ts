// Preserve the original four-by-four centre when expanding to an eight-by-eight map.
const blocks = Array.from({ length: 64 }, (_, n) => ({ col: n % 8, row: Math.floor(n / 8) }))
const central = ({ col, row }: { col: number; row: number }) =>
  col >= 2 && col < 6 && row >= 2 && row < 6
export const plots = [...blocks.filter(central), ...blocks.filter((p) => !central(p))]

/** Free plots bordering at least one house, including diagonal neighbours. */
export function openSlots(occupied: number[]): number[] {
  const taken = new Set(occupied.filter((i) => Number.isInteger(i) && plots[i]))
  if (!taken.size) return [5, 6, 9, 10]
  const built = [...taken].map((id) => plots[id])
  return plots.flatMap(({ col, row }, id) =>
    !taken.has(id) && built.some((p) => Math.abs(col - p.col) <= 1 && Math.abs(row - p.row) <= 1)
      ? [id]
      : [],
  )
}
