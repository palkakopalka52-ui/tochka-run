import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { gapSeconds, inArea, maxAccuracy, measure, newTrack } from '../shared.ts'
import type { Active, Mode, Point, Sample } from '../shared.ts'

const options: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
const locationError = (code: number) =>
  code === 1
    ? 'Разреши доступ к геопозиции в настройках браузера или выбери демо.'
    : code === 3
      ? 'Не дождались GPS. Проверь сигнал и попробуй снова.'
      : 'Не удалось определить местоположение. Проверь GPS.'
function getGPS() {
  if (globalThis.isSecureContext === false)
    throw new Error('Для GPS открой сайт по HTTPS или на localhost.')
  if (!navigator.geolocation) throw new Error('В этом браузере нет доступа к GPS. Можно выбрать демо.')
  return navigator.geolocation
}
export function locate(): Promise<Point> {
  return new Promise((resolve, reject) => {
    const gps = getGPS()
    gps.getCurrentPosition(
      ({ coords }) => {
        const point = { lat: coords.latitude, lon: coords.longitude }
        if (!(coords.accuracy > 0 && coords.accuracy <= maxAccuracy))
          reject(new Error('Низкая точность GPS. Выйди на открытое место и повтори.'))
        else if (!inArea(point))
          reject(new Error('GPS-забеги доступны в Ростове-на-Дону. Попробуй демо.'))
        else resolve(point)
      },
      (e) => reject(new Error(locationError(e.code))),
      options,
    )
  })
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

export function useTracker(active: Active | null, mode: Mode) {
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
  }, [mode, active?.id, stop, release])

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
      watch: number | undefined,
      closed = false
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
      closed = true
      window.clearInterval(timer)
      if (watch !== undefined) navigator.geolocation.clearWatch(watch)
      awake()
    }
    setReading({ ...empty(), running: true, message: 'Ищем сигнал GPS…' })
    const fail = (message: string) => {
      release()
      setReading((r) => ({ ...r, running: false, frozen: r.samples.length > 0, message }))
    }
    try {
      watch = getGPS().watchPosition(
        ({ coords, timestamp }) => {
          if (closed) return
          const s = {
            lat: coords.latitude,
            lon: coords.longitude,
            accuracy: coords.accuracy,
            time: timestamp,
          }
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
        (e) => {
          if (closed) return
          if (e.code === 1) fail(locationError(e.code))
          else setReading((r) => ({ ...r, message: 'Нет сигнала GPS. Ждём восстановления.' }))
        },
        options,
      )
    } catch (e) {
      fail(e instanceof Error ? e.message : locationError(2))
    }
  }

  return { ...reading, start, stop, freeze }
}
