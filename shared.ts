export type Point = { lat: number; lon: number }
export type Sample = Point & { accuracy: number; time: number }
export type Mode = 'gps' | 'demo'
export type Route = { id: string; name: string; points: Point[] }
export type Run = { id: string; name: string; level: number | null; radius: number; created: number }
export type WalkingRoute = { path: Point[]; meters: number; ends: number[]; stops: Point[] }
export type Active = Run & { start: Point; points: Point[]; plan?: WalkingRoute | null }
export type Result = Run & {
  precision?: 'approximate' | 'standard'
  status: 'done' | 'declined'
  meters: number
  seconds: number
  ended: number
}
export type House = { id: string; kind: number; slot: number | null; runId: string }
export type State = {
  name: string
  visible: boolean
  active: Active | null
  history: Result[]
  houses: House[]
  routes: Route[]
}
export type Leader = {
  name: string
  me: boolean
  total: number
  longest: number
  best: number
  runs: number
}
export type Metric = 'best' | 'longest' | 'total' | 'runs'
export const levels = ['Лёгкий', 'Средний', 'Сложный', 'Весь город']
export const limits = [2000, 5000, 10000, Infinity]
export const minimum = 500
export const center = { lat: 47.222, lon: 39.715 }
export const houseNames = [
  'Лесной домик',
  'Дача',
  'Таунхаус',
  'Мельница',
  'Шале',
  'Дом с мансардой',
  'Маяк',
  'Городской дом',
  'Домик у озера',
  'Замок',
  'Пекарня',
  'Дом на дереве',
  'Обсерватория',
  'Пожарная станция',
  'Цветочная лавка',
  'Часовая башня',
  'Дом-гриб',
  'Оранжерея',
  'Пагода',
  'Кинотеатр',
  'Веломастерская',
  'Вокзал',
  'Дом на воде',
  'Летающий дом',
]
export const validPoint = (p: Point) =>
  Number.isFinite(p?.lat) && Number.isFinite(p?.lon) && Math.abs(p.lat) <= 84 && Math.abs(p.lon) <= 180
// Boundary of the bundled pedestrian graph, not the geolocation service.
export const inArea = (p: Point) => p.lat >= 47.18 && p.lat <= 47.33 && p.lon >= 39.55 && p.lon <= 39.86
export function distance(a: Point, b: Point) {
  const r = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)))
}
export function lengthFrom(start: Point, points: Point[]) {
  return points.reduce((m, p, i) => m + distance(points[i - 1] ?? start, p), 0)
}
export function monthKey(ms: number) {
  return new Date(ms + 10800000).toISOString().slice(0, 7)
}
export function ranked(leaders: Leader[], metric: Metric) {
  const sorted = [...leaders].sort((a, b) => b[metric] - a[metric])
  let rank = 0
  return sorted.map((l, i) => {
    if (!i || l[metric] !== sorted[i - 1][metric]) rank = i + 1
    return { ...l, rank }
  })
}
export class Problem extends Error {
  status: number
  constructor(message: string, status = 422) {
    super(message)
    this.status = status
  }
}

export const maxAccuracy = 35
export const localAccuracy = 100
export type GpsPolicy = 'ranked' | 'local'
export const precise = (accuracy: number) => accuracy > 0 && accuracy <= maxAccuracy
// Zero means the source supplied no uncertainty. Only a local, unranked run
// can use such a fix. Keep the original value for validation and display.
export const usableAccuracy = (accuracy: number, policy: GpsPolicy) =>
  precise(accuracy) ||
  (policy === 'local' && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= localAccuracy)
export const accuracyText = (accuracy: number) =>
  accuracy > 0 ? '±' + Math.ceil(accuracy) + ' м' : 'Точность неизвестна'

export const gapSeconds = 90
export const targetRadius = 50

type Progress = {
  first?: Sample
  last?: Sample
  anchor?: Sample
  meters: number
  count: number
  next: number
  nearSince?: number
  warning: string
}

export function newTrack(): Progress {
  return { meters: 0, count: 0, next: 0, warning: '' }
}

// One pass on the server and one step per fix in the browser. Skipped fixes
// cannot move the last trusted position or mark a checkpoint as visited.
export function measure(
  run: Active,
  track: Progress,
  s: Sample,
  policy: GpsPolicy = 'ranked',
): Progress {
  const skip = (warning: string) => ({ ...track, warning })
  if (!usableAccuracy(s.accuracy, policy))
    return skip(
      accuracyText(s.accuracy) +
        '. Для записи нужна погрешность до ' +
        (policy === 'local' ? localAccuracy : maxAccuracy) +
        ' м. Ждём новый замер.',
    )
  const prev = track.last
  if (!prev && distance(s, run.start) > targetRadius)
    return skip('Подойди к старту на 50 м, чтобы начать запись.')
  // Two observations for an imprecise checkpoint. A single drift into the
  // finish circle must not award a house, even on the local version.
  let next = track.next
  let nearSince: number | undefined
  if (next < run.points.length && distance(s, run.points[next]) <= targetRadius) {
    const since = track.nearSince
    if (
      precise(s.accuracy) ||
      (since !== undefined && s.time - since >= 2000 && s.time - since <= 15000)
    )
      next++
    else nearSince = since !== undefined && s.time - since <= 15000 ? since : s.time
  }
  let meters = track.meters,
    anchor = track.anchor ?? s
  if (prev) {
    const elapsed = (s.time - prev.time) / 1000
    if (elapsed <= 0) return skip('Ждём нового измерения GPS.')
    const jump = distance(prev, s)
    if (elapsed > gapSeconds) {
      // Time still elapses during a gap. Never credit unobserved distance.
      if (jump > targetRadius)
        return skip(
          'Сигнал пропадал. Вернись в радиус 50 м от последней отметки или начни запись заново.',
        )
      anchor = s
    } else {
      const allowance = (p: Sample) => Math.min(p.accuracy || maxAccuracy, maxAccuracy)
      if (jump > 10 * elapsed + allowance(prev) + allowance(s))
        return skip('Скачок GPS. Ждём следующего измерения.')
      const step = distance(anchor, s)
      // Include a short residual leg once on confirmation. Otherwise an
      // uncertainty of 100 m can swallow the last part of the route.
      const confirmed = next > track.next && (!precise(anchor.accuracy) || !precise(s.accuracy))
      if (
        confirmed ||
        step >= Math.max(5, anchor.accuracy || targetRadius, s.accuracy || targetRadius)
      ) {
        meters += step
        anchor = s
      }
    }
  }
  return {
    first: track.first ?? s,
    last: s,
    anchor,
    count: track.count + 1,
    next,
    nearSince,
    meters,
    warning: '',
  }
}

export function checkTrack(run: Active, samples: Sample[], now: number, policy: GpsPolicy = 'ranked') {
  let progress = newTrack()
  for (const [i, s] of samples.entries()) {
    if (s.time < run.created - 10000 || s.time > now + 10000 || (i && s.time <= samples[i - 1].time))
      throw new Problem('Проверь время на устройстве.')
    progress = measure(run, progress, s, policy)
  }
  const { first, last, meters, next, warning } = progress
  if (progress.nearSince !== undefined)
    throw new Problem('Останься у точки ещё на несколько секунд для повторного замера.')
  if (!first || !last || progress.count < 3)
    throw new Problem(warning || 'Слишком мало измерений GPS. Продолжи запись.')
  const seconds = (last.time - first.time) / 1000
  if (next !== run.points.length || distance(last, run.points.at(-1)!) > targetRadius)
    throw new Problem(warning || 'Пройди все точки по порядку и подойди к финишу на 50 м.')
  if (meters < Math.max(50, run.radius - 100 * run.points.length) || meters > 10 * seconds)
    throw new Problem('Не удалось подтвердить пройденную дистанцию.')
  return { meters: Math.round(meters), seconds: Math.round(seconds) }
}
