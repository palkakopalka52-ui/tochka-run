import { createRouter } from '../walk-core.ts'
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
const ready = load()
self.onmessage = async ({ data: { id, start, points, editor } }) => {
  try {
    const walk = await ready
    self.postMessage({ id, result: walk(start, points, editor) })
  } catch {
    self.postMessage({ id, error: true })
  }
}
