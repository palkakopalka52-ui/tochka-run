import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { gapSeconds, inArea, maxAccuracy, measure, newTrack } from '../shared.ts'
import type { Active, Mode, Point, Sample } from '../shared.ts'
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
export async function locate(viaTelegram = telegramGPS()): Promise<Point> {
  const signal = new AbortController().signal
  if (viaTelegram && (await checkTelegramGPS(signal))) {
    const { lat, lon, accuracy } = await telegramFix(signal)
    return validStart({ lat, lon }, accuracy)
  }
  return browserStart()
}
function validStart(point: Point, accuracy: number) {
  if (!(accuracy > 0 && accuracy <= maxAccuracy))
    throw Error('Низкая точность GPS. Выйди на открытое место и повтори.')
  if (!inArea(point)) throw Error('GPS-забеги доступны в Ростове-на-Дону. Выбери старт в центре.')
  return point
}
function browserStart(): Promise<Point> {
  return new Promise((resolve, reject) => {
    const gps = getGPS()
    gps.getCurrentPosition(
      ({ coords }) => {
        try {
          resolve(validStart({ lat: coords.latitude, lon: coords.longitude }, coords.accuracy))
        } catch (e) {
          reject(e)
        }
      },
      (e) => reject(new Error(locationError(e.code))),
      options,
    )
  })
}

// LocationManager returns a single fix. Never overlap native requests and
// suspend both sources while the Mini App is in the background.
function follow(
  viaTelegram: boolean,
  fix: (sample: Sample) => void,
  fail: (message: string) => void,
  warn: (message: string) => void,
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
    let timer: number | undefined, watch: number | undefined
    cancel = () => {
      controller.abort()
      window.clearTimeout(timer)
      if (watch !== undefined) navigator.geolocation.clearWatch(watch)
    }
    async function poll() {
      try {
        const sample = await telegramFix(signal)
        if (!signal.aborted && isForeground()) fix(sample)
        if (!signal.aborted) timer = window.setTimeout(poll, 3000)
      } catch (err) {
        if (signal.aborted) return
        if (err instanceof LocationTimeout) {
          warn('Нет ответа от Telegram. Ждём GPS…')
          timer = window.setTimeout(poll, 3000)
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
        watch = getGPS().watchPosition(
          ({ coords, timestamp }) => {
            if (!signal.aborted && isForeground())
              fix({
                lat: coords.latitude,
                lon: coords.longitude,
                accuracy: coords.accuracy,
                time: timestamp,
              })
          },
          (e) => {
            if (signal.aborted) return
            if (e.code === 1) fail(locationError(e.code))
            else warn('Нет сигнала GPS. Ждём восстановления.')
          },
          options,
        )
      } catch (e) {
        queueMicrotask(() => {
          if (!signal.aborted) fail(e instanceof Error ? e.message : locationError(2))
        })
      }
    }
  }
  document.addEventListener('visibilitychange', update)
  window.addEventListener('tochka-visibility', update)
  update()
  return () => {
    cancel?.()
    document.removeEventListener('visibilitychange', update)
    window.removeEventListener('tochka-visibility', update)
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

export function useTracker(active: Active | null, mode: Mode, viaTelegram: boolean) {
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
        progress = measure(active, progress, s)
        const { meters, warning, next, count } = progress
        if (warning) {
          setReading((r) => ({ ...r, message: warning }))
          return
        }
        setReading((r) => ({
          ...r,
          samples: [...r.samples, s],
          meters: Math.round(meters),
          next,
          message: '',
        }))
        if (count >= 20000) fail('Достигнут лимит записи. Заверши забег, если цель уже пройдена.')
      },
      fail,
      (message) => setReading((r) => ({ ...r, message })),
    )
  }

  return { ...reading, start, stop, freeze, viaTelegram }
}
