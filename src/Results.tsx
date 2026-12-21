import { useEffect, useState } from 'react'
import { Flag, MapPinOff, ChevronRight, ChevronLeft, Trophy } from 'lucide-react'
import { levels, monthKey, ranked } from '../shared.ts'
import type { Metric, Result, Mode, State, Leader } from '../shared.ts'
import { api, km, len, time, staticDemo } from './client.ts'
const labels = { best: 'Дальняя точка', longest: 'Длинный забег', total: 'Километры', runs: 'Забеги' }

const monthName = (key: string, short = false) =>
  new Date(key + '-01T12:00Z')
    .toLocaleDateString('ru-RU', { month: 'long', year: short ? undefined : 'numeric' })
    .replace(' г.', '')
export function Stats({ list, open }: { list: Result[]; open: () => void }) {
  const month = monthKey(Date.now())
  const current = list.filter(
    (r) => monthKey(r.ended) === month && (r.status === 'done' || r.level !== null),
  )
  const runs = current.filter((r) => r.status === 'done')
  return (
    <button className="stats panel" onClick={open}>
      <span className="row">
        <span className="h2">За {monthName(month, true)}</span>
        <ChevronRight size={22} />
      </span>
      <span className="numbers">
        <span>
          <b>{runs.length}</b>Забеги
        </span>
        <span>
          <b>{km(runs.reduce((a, r) => a + r.meters, 0))}</b>Километры
        </span>
        <span>
          <b>{current.length - runs.length}</b>Отказы
        </span>
      </span>
    </button>
  )
}
export function Ranking({ profile, mode, state }: { profile: () => void; mode: Mode; state: State }) {
  const month = monthKey(Date.now())
  const [key, setKey] = useState(month),
    [metric, change] = useState<Metric>('best'),
    [rows, setRows] = useState<Leader[]>(),
    [failed, fail] = useState(false)
  useEffect(() => {
    let active = true
    setRows(undefined)
    fail(false)
    api<Leader[]>('rankings?month=' + key + '&mode=' + mode)
      .then((r) => {
        if (active) setRows(r)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [key, state, mode])
  function shift(step: number) {
    const d = new Date(key + '-10T00:00Z')
    d.setUTCMonth(d.getUTCMonth() + step)
    setKey(monthKey(d.getTime()))
  }
  return (
    <section className="panel box board">
      <div className="board-head">
        <div className="seg nominations">
          {(Object.keys(labels) as Metric[]).map((k) => (
            <button key={k} aria-pressed={metric === k} onClick={() => change(k)}>
              {labels[k]}
            </button>
          ))}
        </div>
        <div className="month">
          <button aria-label="Предыдущий месяц" disabled={key === '2000-01'} onClick={() => shift(-1)}>
            <ChevronLeft />
          </button>
          <b>{monthName(key)}</b>
          <button aria-label="Следующий месяц" disabled={key >= month} onClick={() => shift(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <p>
        {
          {
            best: 'Максимальное расстояние по прямой от старта до достигнутой точки.',
            longest: 'Самый длинный забег от старта до финиша.',
            runs: 'Количество завершённых забегов к случайным точкам.',
            total: 'Сумма километров в завершённых случайных забегах.',
          }[metric]
        }{' '}
        {staticDemo
          ? 'Здесь твои личные результаты по случайным точкам.'
          : 'В зачёте участвуют только GPS-забеги со случайной целью.'}
      </p>
      {rows?.length ? (
        <ol className="list">
          {ranked(rows, metric).map((r, i) => (
            <li key={i}>
              <strong>{staticDemo ? <Trophy aria-label="Личный результат" /> : r.rank}</strong>
              <b>
                {r.name}
                {r.me ? ' (ты)' : ''}
              </b>
              <strong>{metric === 'runs' ? r.runs : len(r[metric])}</strong>
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty">
          <Trophy />
          <h2>
            {failed
              ? 'Не получилось загрузить рейтинг'
              : !rows
                ? 'Загрузка…'
                : 'В этом месяце пока нет результатов'}
          </h2>
        </div>
      )}
      {(staticDemo || mode === 'demo' || !state.visible) && (
        <button className="secondary" onClick={profile}>
          {staticDemo ? 'Общий рейтинг' : mode === 'demo' ? 'Перейти к GPS' : 'Настроить участие'}
        </button>
      )}
    </section>
  )
}
export function HistoryPage({ state, mode }: { state: State; mode: Mode }) {
  const [filter, set] = useState('Все')
  const list = state.history
    .filter((r) => r.status === 'done' || r.level !== null)
    .filter((r) => filter === 'Все' || (filter === 'Финиши') === (r.status === 'done'))
  return (
    <section className="panel box">
      <div className="board-head">
        <div className="seg">
          {['Все', 'Финиши', 'Отказы'].map((f) => (
            <button key={f} onClick={() => set(f)} aria-pressed={filter === f}>
              {f}
            </button>
          ))}
        </div>
        <span className="hint">
          {mode === 'demo' ? 'История симуляций без GPS' : 'Личная история GPS-забегов'}
        </span>
      </div>
      <ul className="list">
        {list.map((r) => (
          <li key={r.id}>
            {r.status === 'done' ? <Flag /> : <MapPinOff />}
            <div>
              <b>{r.name}</b>
              <small>
                {new Date(r.ended).toLocaleDateString('ru-RU', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'Europe/Moscow',
                })}{' '}
                · {r.level === null ? 'Свой маршрут' : levels[r.level]}
              </small>
            </div>
            <div className="right">
              <strong>
                {r.status === 'done'
                  ? (r.precision === 'approximate' ? '≈ ' : '') + len(r.meters)
                  : 'Отказ'}
              </strong>
              {r.status === 'done' && <small>{time(r.seconds)}</small>}
            </div>
          </li>
        ))}
      </ul>
      {!list.length && <p className="empty">Здесь пока нет записей</p>}
    </section>
  )
}
