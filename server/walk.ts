import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRouter } from '../walk-core.ts'

const compressed = readFileSync(new URL('../data/walk.gz', import.meta.url))
export const walk = createRouter(JSON.parse(gunzipSync(compressed).toString()))
