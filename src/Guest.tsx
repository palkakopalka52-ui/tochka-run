import { Art } from './Art.tsx'
import { km, staticDemo } from './client.ts'
import type { Mode, State } from '../shared.ts'
import { ChevronRight, MapPin, Navigation } from 'lucide-react'

const skyline = [12, 19, 9].map((kind, slot) => ({ kind, slot, id: String(slot), runId: '' }))
export function Welcome({ close }: { close: () => void }) {
  return (
    <>
      <div className="welcome-strip">
        <Art kind="banner" homes={skyline} />
        <Art kind="runner" />
      </div>
      <p>Добеги до случайной точки в Ростове и получи дом для своего города.</p>
      <p>
        Это демоверсия с GPS и симуляцией на 30 секунд. Общий рейтинг и синхронизация пока отключены.
      </p>
      <p className="hint">
        Прогресс хранится на устройстве. Для GPS оставь «Точку» открытой, а экран включённым.
      </p>
      <button className="primary" onClick={close}>
        Начать
      </button>
    </>
  )
}
type ProfileProps = {
  state: State
  mode: Mode
  busy: boolean
  save: (name: string, visible: boolean) => void
  changeLocation: () => void
  remove: () => void
}
export function Profile({ state, mode, busy, save, changeLocation, remove }: ProfileProps) {
  const runs = state.history.filter((r) => r.status === 'done')
  const gps = mode === 'gps'
  return (
    <>
      <div className="guest-heading">
        <span>
          <Art kind="avatar" />
        </span>
        <div>
          <h3>{state.name}</h3>
          <small>Ростов-на-Дону</small>
        </div>
      </div>
      <div className="numbers guest-totals">
        <span>
          <b>{runs.length}</b>Забеги
        </span>
        <span>
          <b>{km(runs.reduce((sum, r) => sum + r.meters, 0))}</b>Километры
        </span>
        <span>
          <b>{state.houses.length}</b>Дома
        </span>
      </div>
      <button className="mode-choice guest-mode" onClick={changeLocation}>
        {gps ? <Navigation /> : <MapPin />}
        {gps ? 'С GPS' : 'Без GPS'}
        <ChevronRight size={18} />
      </button>
      {(staticDemo || gps) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            save(String(f.get('name')).trim(), f.has('visible'))
          }}
        >
          <label>
            Псевдоним
            <input name="name" autoComplete="off" defaultValue={state.name} maxLength={30} required />
          </label>
          {!staticDemo && (
            <>
              <label className="consent">
                <input type="checkbox" name="visible" defaultChecked={state.visible} />
                Участвовать в рейтинге
              </label>
              <p className="hint">
                Участники увидят псевдоним и итоги GPS-забегов за все месяцы. Координаты и отказы
                останутся личными. Убери галочку, чтобы скрыть итоги.
              </p>
            </>
          )}
          <button disabled={busy} className="primary">
            Сохранить
          </button>
        </form>
      )}
      <p className="hint">
        {staticDemo
          ? 'Профиль хранится на этом устройстве. У каждого режима свой город и история.'
          : (gps ? '' : 'Сменить псевдоним можно в режиме GPS. ') +
            'Профиль привязан к браузеру и удаляется после 90 дней без активности. При очистке cookie доступ к нему потеряется.'}
      </p>
      <button className="textbtn danger" onClick={remove}>
        Удалить профиль
      </button>
    </>
  )
}
