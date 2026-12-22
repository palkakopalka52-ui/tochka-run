import { createRouter } from '../walk-core.ts'
import { inArea, Problem } from '../shared.ts'
import type { Point } from '../shared.ts'
import { regionalDraw, regionalRoute } from '../regional.ts'
async function load() {
  const data = await fetch(new URL('../data/walk.gz', import.meta.url))
  if (!data.ok) throw Error()
  const bytes = new Uint8Array(await data.arrayBuffer())
  const stream = new Blob([bytes]).stream()
  const net = await new Response(
    bytes[0] === 31 ? stream.pipeThrough(new DecompressionStream('gzip')) : stream,
  ).json()
  return createRouter(net)
}
let ready: ReturnType<typeof load> | undefined
type Job = {
  id: number
  start: Point
  points: Point[]
  editor: boolean
  level?: number
  simulation?: boolean
}
self.onmessage = async ({
  data: { id, start, points, editor, level, simulation },
}: MessageEvent<Job>) => {
  try {
    let result
    if (level !== undefined) result = await regionalDraw(start, level, simulation)
    else if (!inArea(start) || !points.every(inArea)) result = await regionalRoute(start, points, editor)
    else result = (await (ready ??= load()))(start, points, editor)
    self.postMessage({ id, result })
  } catch (e) {
    ready = undefined
    self.postMessage({
      id,
      error: e instanceof Problem ? e.message : 'Не загрузились пешеходные дорожки. Попробуй снова.',
    })
  }
}
