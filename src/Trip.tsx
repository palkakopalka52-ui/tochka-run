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
  show: (dialog: 'cancel' | 'help' | 'decline' | 'stop') => void
  finish: () => void
  clearError: () => void
}
export function Trip({ active, mode, tr, busy, show, finish, clearError, settings }: Props) {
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
      {recording && (
        <div className="row">
          <h1>{mode === 'demo' ? 'Симуляция' : 'Пробежка'}</h1>
          <button aria-label="Правила" className="plain" onClick={() => show('help')}>
            <CircleHelp size={21} />
          </button>
        </div>
      )}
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
                {active.points.length === 1
                  ? 'до финиша'
                  : 'до точки ' + Math.min(tr.next + 1, active.points.length)}
                {mode === 'gps' ? ' по прямой' : ''}
              </small>
            </span>
            <span>
              {len(tr.meters)}
              <small>пройдено</small>
            </span>
            <span>
              {time(tr.seconds)}
              <small>{mode === 'demo' ? 'расчётное время' : 'время'}</small>
            </span>
          </div>
          <Energy meters={tr.meters} settings={settings} />
          {mode === 'gps' && (
            <p role="status">
              {last && !tr.message && (
                <span className="fix-info">
                  {accuracyText(last.accuracy)} · {!precise(last.accuracy) && 'Примерная запись. '}
                </span>
              )}
              {tr.message || (remain <= 50 ? 'Ты у цели.' : 'Держи страницу открытой.')}
            </p>
          )}
          <button className="primary" disabled={busy || (mode === 'gps' && !last)} onClick={finish}>
            <Flag />
            {tr.frozen ? 'Повторить отправку' : mode === 'demo' ? 'Сразу к финишу' : 'Финишировать'}
          </button>
          <button className="secondary" onClick={() => show('stop')}>
            <Square size={16} /> {mode === 'demo' ? 'Остановить симуляцию' : 'Остановить запись'}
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
          <button
            className="primary"
            disabled={busy}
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
      {!recording && (
        <button
          className="textbtn"
          disabled={busy}
          onClick={() => show(active.level === null ? 'cancel' : 'decline')}
        >
          {active.level === null ? 'Отменить маршрут' : 'Отказаться от точки'}
        </button>
      )}
      {!recording && mode === 'gps' && (
        <p className="trip-tip">Стартуй в пределах 50 м от метки. Проверяй переходы на месте.</p>
      )}
    </div>
  )
}
