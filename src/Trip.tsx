import { Play, Flag, CircleHelp, MapPin, Square } from 'lucide-react'
import { accuracyText, levels, distance, precise } from '../shared.ts'
import type { Active, Mode } from '../shared.ts'
import type { useTracker } from './useTracker.ts'
import { len, time } from './client.ts'

import { Energy, type EnergySettings } from './Energy.tsx'

type Props = {
  settings: EnergySettings
  active: Active
  mode: Mode
  tr: ReturnType<typeof useTracker>
  busy: boolean
  startAccuracy?: number
  changeSource?: () => void
  show: (dialog: 'cancel' | 'help' | 'decline' | 'stop') => void
  finish: () => void
  clearError: () => void
}
export function Trip({
  active,
  mode,
  tr,
  busy,
  show,
  finish,
  clearError,
  settings,
  startAccuracy,
  changeSource,
}: Props) {
  const recording = tr.running || tr.frozen
  const final = active?.points.at(-1),
    last = tr.samples.at(-1)
  const to = active?.points[tr.next] ?? final
  const remain =
    mode === 'demo'
      ? Math.max(0, (active.plan?.ends[tr.next] ?? active.plan?.meters ?? active.radius) - tr.meters)
      : to
        ? distance(last ?? active.start, to)
        : 0
  return (
    <div className="trip">
      <div className="row">
        <h1>{recording ? 'Пробежка' : 'Точка выбрана'}</h1>
        <button aria-label="Правила" className="plain" onClick={() => show('help')}>
          <CircleHelp size={21} />
        </button>
      </div>
      <div className="destination">
        <MapPin />
        <div>
          <b>{active.name}</b>
          <small>
            {active.level === null
              ? 'Свой маршрут · ' + active.points.length + ' т.'
              : levels[active.level] + ' · ' + len(active.radius) + ' по прямой'}
          </small>
        </div>
      </div>
      {recording ? (
        <>
          <div className="live">
            <span>
              {len(remain)}
              <small>
                до точки {Math.min(tr.next + 1, active.points.length)}{' '}
                {mode === 'gps' ? 'по прямой' : ''}
              </small>
            </span>
            <span>
              {len(tr.meters)}
              <small>пройдено</small>
            </span>
            <span>
              {time(tr.seconds)}
              <small>время</small>
            </span>
          </div>
          <Energy meters={tr.meters} settings={settings} />
          {mode === 'gps' && (
            <p role="status">
              {last && !tr.message && (
                <span className="fix-info">
                  {tr.viaTelegram ? 'Telegram' : 'GPS'} · {accuracyText(last.accuracy)} ·{' '}
                  {!precise(last.accuracy) && 'Примерная запись. '}
                </span>
              )}
              {tr.message ||
                (remain <= 50
                  ? 'Ты у цели. Проверь, что все точки пройдены.'
                  : 'Держи страницу открытой во время записи.')}
            </p>
          )}
          <button className="primary" disabled={busy || (mode === 'gps' && !last)} onClick={finish}>
            <Flag />
            {tr.frozen ? 'Повторить отправку' : mode === 'demo' ? 'Сразу к финишу' : 'Финишировать'}
          </button>
          {mode === 'demo' && (
            <p role="status">Симуляция за 30 секунд. На финише засчитаем весь маршрут.</p>
          )}
          <button className="secondary" onClick={() => show('stop')}>
            <Square size={16} /> Остановить запись
          </button>
        </>
      ) : (
        <>
          {tr.message && <p role="alert">{tr.message}</p>}
          {active.plan ? (
            <Energy meters={active.plan.meters} settings={settings} label="По улицам" />
          ) : (
            <p role="alert">Путь по улицам не найден. Проверь доступ к финишу на месте.</p>
          )}
          {mode === 'gps' && (changeSource || startAccuracy !== undefined) && (
            <div className="start-hint source-choice">
              <span>
                {tr.viaTelegram ? 'GPS Telegram' : 'GPS браузера'}
                {startAccuracy !== undefined && ' · ' + accuracyText(startAccuracy)}
              </span>
              {changeSource && (
                <button onClick={changeSource} disabled={busy}>
                  Сменить GPS
                </button>
              )}
            </div>
          )}
          <button
            className="primary"
            onClick={() => {
              clearError()
              window.scrollTo(0, 0)
              tr.start()
            }}
          >
            <Play size={19} fill="currentColor" />
            {mode === 'demo' ? 'Начать симуляцию' : 'Начать пробежку'}
          </button>
        </>
      )}
      <button
        className="textbtn"
        disabled={busy}
        onClick={() => show(active.level === null ? 'cancel' : 'decline')}
      >
        {active.level === null ? 'Отменить маршрут' : 'Отказаться от точки'}
      </button>
      {!recording && (
        <p className="trip-tip">
          {mode === 'demo'
            ? 'Без GPS · 30 секунд · В одну сторону'
            : 'Стартуй в пределах 50 м от отметки. Оставь «Точку» открытой, а экран включённым. При перезагрузке трек потеряется. Проверь переходы на месте.'}
        </p>
      )}
    </div>
  )
}
