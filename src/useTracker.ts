import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  accuracyText,
  gapSeconds,
  inArea,
  maxAccuracy,
  measure,
  newTrack,
  precise,
  usableAccuracy,
} from '../shared.ts'
import type { Active, GpsPolicy, Mode, Point, Sample } from '../shared.ts'
import { checkTelegramGPS, isForeground, telegramFix, telegramGPS, LocationTimeout } from './telegram.ts'

const options: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
const locationError = (code: number) =>
  code === 1
    ? 'Разреши доступ к геопозиции в настройках браузера или выбери старт без GPS.'
    : code === 3
      ? 'Не дождались GPS. Проверь сигнал и попробуй снова.'
      : 'Не удалось определить местоположение. Проверь GPS.'
function getGPS() {
  if (globalThis.isSecureContext === false)
    throw new Error('Для GPS открой сайт по HTTPS или на localhost.')
  if (!navigator.geolocation) throw new Error('В этом браузере нет доступа к GPS. Выбери старт без GPS.')
  return navigator.geolocation
}
export type StartFix = { point: Point; accuracy: number; received: number; previewOnly: boolean }

export async function locate(
  viaTelegram = telegramGPS(),
  policy: GpsPolicy = 'ranked',
  onStatus: (message: string) => void = () => {},
  signal?: AbortSignal,
): Promise<StartFix> {
  signal?.throwIfAborted()
  let unsubscribe: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let abort: (() => void) | undefined
  try {
    return await new Promise<StartFix>((resolve, reject) => {
      let best: StartFix | undefined
      let received = false
      const finish = () => {
        if (!received) return reject(Error(locationError(3)))
        if (!best)
          return reject(
            Error('GPS-забеги доступны в Ростове-на-Дону. Проверь позицию или выбери старт в центре.'),
          )
        if (best.previewOnly && policy === 'ranked') {
          return reject(
            Error(
              accuracyText(best.accuracy) +
                '. Нужна погрешность до ' +
                maxAccuracy +
                ' м. Включи точную геопозицию для ' +
                (viaTelegram
                  ? 'Telegram или выбери GPS встроенного браузера.'
                  : 'браузера и попробуй снова.'),
            ),
          )
        }
        resolve(best)
      }
      abort = () => reject(signal?.reason)
      signal?.addEventListener('abort', abort, { once: true })
      const deadline = Date.now() + 25000
      timer = setTimeout(finish, 25000)
      unsubscribe = follow(
        viaTelegram,
        ({ lat, lon, accuracy }) => {
          if (!received) {
            received = true
            clearTimeout(timer)
            timer = setTimeout(finish, Math.min(6500, deadline - Date.now()))
          }
          const point = { lat, lon }
          if (
            inArea(point) &&
            Number.isFinite(accuracy) &&
            accuracy >= 0 &&
            (!best || !best.accuracy || (accuracy > 0 && accuracy <= best.accuracy))
          )
            best = {
              point,
              accuracy,
              received: Date.now(),
              previewOnly: !usableAccuracy(accuracy, policy),
            }
          if (best && precise(best.accuracy)) return finish()
          onStatus(
            best
              ? accuracyText(best.accuracy) + '. Уточняем старт…'
              : 'Позиция вне Ростова. Уточняем старт…',
          )
        },
        (message) => reject(Error(message)),
        onStatus,
        1500,
      )
    })
  } finally {
    clearTimeout(timer)
    if (abort) signal?.removeEventListener('abort', abort)
    unsubscribe?.()
  }
}

// LocationManager returns a single fix. Never overlap native requests and
// suspend both sources while the Mini App is in the background.
function follow(
  viaTelegram: boolean,
  fix: (sample: Sample) => boolean | void,
  fail: (message: string) => void,
  warn: (message: string) => void,
  interval = 3000,
) {
  let cancel: (() => void) | undefined
  function update() {
    cancel?.()
    if (!isForeground()) {
      warn('Запись приостановлена. Вернись к последней отметке.')
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout> | undefined, watch: number | undefined
    cancel = () => {
      controller.abort()
      clearTimeout(timer)
      if (watch !== undefined) navigator.geolocation.clearWatch(watch)
    }
    async function poll() {
      try {
        const sample = await telegramFix(signal)
        if (!signal.aborted && isForeground()) fix(sample)
        if (!signal.aborted) timer = setTimeout(poll, interval)
      } catch (err) {
        if (signal.aborted) return
        if (err instanceof LocationTimeout) {
          warn('Нет ответа от Telegram. Ждём GPS…')
          timer = setTimeout(poll, interval)
        } else fail(err instanceof Error ? err.message : locationError(2))
      }
    }
    if (viaTelegram) {
      void checkTelegramGPS(signal)
        .then(() => {
          if (!signal.aborted) void poll()
        })
        .catch((e) => {
          if (!signal.aborted) fail(e.message)
        })
    } else {
      try {
        const gps = getGPS()
        const onError = (e: GeolocationPositionError) => {
          if (signal.aborted) return
          if (e.code === 1) fail(locationError(e.code))
          else warn('Нет сигнала GPS. Ждём восстановления.')
        }
        // watchPosition may go quiet when the runner stops at a checkpoint.
        // Request one fresh fix if the watch hasn't confirmed it in time.
        let confirmation = 0
        const onPosition = ({ coords, timestamp }: GeolocationPosition) => {
          if (signal.aborted || !isForeground()) return
          const needsConfirmation = fix({
            lat: coords.latitude,
            lon: coords.longitude,
            accuracy: coords.accuracy,
            time: timestamp,
          })
          if (!needsConfirmation) {
            clearTimeout(timer)
            timer = undefined
            confirmation++
          } else if (timer === undefined) {
            const current = ++confirmation
            timer = setTimeout(() => {
              if (signal.aborted || !isForeground()) return
              gps.getCurrentPosition(
                (position) => {
                  if (current === confirmation) onPosition(position)
                },
                (error) => {
                  if (current === confirmation) onError(error)
                },
                options,
              )
            }, 2500)
          }
        }
        watch = gps.watchPosition(onPosition, onError, options)
      } catch (e) {
        queueMicrotask(() => {
          if (!signal.aborted) fail(e instanceof Error ? e.message : locationError(2))
        })
      }
    }
  }
  globalThis.document?.addEventListener('visibilitychange', update)
  globalThis.window?.addEventListener('tochka-visibility', update)
  update()
  return () => {
    cancel?.()
    globalThis.document?.removeEventListener('visibilitychange', update)
    globalThis.window?.removeEventListener('tochka-visibility', update)
  }
}

type Reading = {
  running: boolean
  frozen: boolean
  samples: Sample[]
  meters: number
  seconds: number
  next: number
  message: string
}
const empty = (): Reading => ({
  running: false,
  frozen: false,
  samples: [],
  meters: 0,
  seconds: 0,
  next: 0,
  message: '',
})

// A lock may disappear when the tab is hidden. A late request must not keep
// the screen on after the runner has already stopped or changed tasks.
function keepScreenAwake() {
  let lock: WakeLockSentinel | undefined,
    pending = false,
    closed = false
  const acquire = async () => {
    if (closed || pending || document.hidden || !navigator.wakeLock || (lock && !lock.released)) return
    pending = true
    try {
      const next = await navigator.wakeLock.request('screen')
      if (closed || document.hidden) await next.release()
      else lock = next
    } catch {
      /* Battery saving and browser policy may prevent this. */
    } finally {
      pending = false
    }
  }
  document.addEventListener('visibilitychange', acquire)
  void acquire()
  return () => {
    closed = true
    document.removeEventListener('visibilitychange', acquire)
    void lock?.release().catch(() => {})
  }
}

export function useTracker(active: Active | null, mode: Mode, viaTelegram: boolean, policy: GpsPolicy) {
  const [reading, setReading] = useState(empty)
  const cleanup = useRef<null | (() => void)>(null)
  const release = useCallback(() => {
    cleanup.current?.()
    cleanup.current = null
  }, [])
  const stop = useCallback(() => {
    release()
    setReading(empty())
  }, [release])
  const freeze = useCallback(() => {
    release()
    setReading((r) => (r.running ? { ...r, running: false, frozen: true, message: '' } : r))
  }, [release])
  useLayoutEffect(() => {
    stop()
    return release
  }, [mode, active?.id, stop, release, viaTelegram])

  function start() {
    if (!active || cleanup.current || reading.frozen) return
    const started = Date.now()
    if (mode === 'demo') {
      const run = active
      setReading({ ...empty(), running: true })
      const interval = window.setInterval(() => {
        const elapsed = (Date.now() - started) / 1000
        const ratio = Math.min(1, elapsed / 30)
        const meters = Math.round(ratio * (run.plan?.meters ?? run.radius))
        setReading((r) => ({
          ...r,
          meters,
          seconds: Math.round(meters * 0.36),
          next:
            run.plan?.ends.filter((m) => m <= meters).length ?? Math.floor(ratio * run.points.length),
        }))
        if (ratio === 1) window.clearInterval(interval)
      }, 100)
      cleanup.current = () => window.clearInterval(interval)
      return
    }
    let progress = newTrack(),
      unsubscribe: (() => void) | undefined
    const awake = keepScreenAwake()
    const timer = window.setInterval(() => {
      const now = Date.now()
      const seconds = progress.first ? Math.max(0, Math.floor((now - progress.first.time) / 1000)) : 0
      const gap = progress.last && now - progress.last.time > gapSeconds * 1000
      setReading((r) => ({
        ...r,
        seconds,
        message:
          gap && !progress.warning
            ? 'Запись прервалась. Для продолжения нужен GPS рядом с последней отметкой.'
            : r.message,
      }))
    }, 1000)
    cleanup.current = () => {
      window.clearInterval(timer)
      unsubscribe?.()
      awake()
    }
    setReading({ ...empty(), running: true, message: 'Ищем сигнал GPS…' })
    const fail = (message: string) => {
      release()
      setReading((r) => ({ ...r, running: false, frozen: r.samples.length > 0, message }))
    }
    unsubscribe = follow(
      viaTelegram,
      (s) => {
        progress = measure(active, progress, s, policy)
        const { meters, warning, next, count, nearSince } = progress
        if (warning) {
          setReading((r) => ({ ...r, message: warning }))
          return nearSince !== undefined
        }
        setReading((r) => ({
          ...r,
          samples: [...r.samples, s],
          meters: Math.round(meters),
          next,
          message: nearSince === undefined ? '' : 'Ты у точки. Подожди ещё один замер GPS.',
        }))
        if (count >= 20000) fail('Достигнут лимит записи. Заверши забег, если цель уже пройдена.')
        return nearSince !== undefined
      },
      fail,
      (message) => setReading((r) => ({ ...r, message })),
    )
  }

  return { ...reading, start, stop, freeze, viaTelegram }
}
