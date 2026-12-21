import { useEffect, useState } from 'react'
import type { Point, WalkingRoute } from '../shared.ts'
import { api } from './client.ts'

export function useWalking(start: Point, points: Point[]) {
  const [result, set] = useState<{
    start: Point
    points: Point[]
    plan?: WalkingRoute
    error?: string
  }>()
  useEffect(() => {
    if (!points.length) return
    let stale = false
    const handle = window.setTimeout(() => {
      api<WalkingRoute>('route', { start, points })
        .then((plan) => {
          if (!stale) set({ start, points, plan })
        })
        .catch((e) => {
          if (!stale)
            set({ start, points, error: e instanceof Error ? e.message : 'Не удалось построить путь.' })
        })
    }, 140)
    return () => {
      stale = true
      window.clearTimeout(handle)
    }
  }, [start, points])
  return result?.start === start && result.points === points ? result : undefined
}
