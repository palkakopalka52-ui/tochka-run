import { Art } from './Art.tsx'
import { km, staticDemo } from './client.ts'
import type { Mode, State } from '../shared.ts'
import { Trophy } from 'lucide-react'
import { profileScore } from '../rewards.ts'

const skyline = [12, 19, 9].map((kind, slot) => ({ kind, slot, id: String(slot), runId: '' }))
export function Welcome({ close, start }: { close: () => void; start: () => void }) {
  return (
    <>
      <div className="welcome-strip">
        <Art kind="banner" homes={skyline} />
        <Art kind="runner" />
      </div>
      <p>Беги к случайной точке, зарабатывай очки и строй свой город.</p>
      <small>
        Демоверсия. Прогресс хранится на этом устройстве отдельно для пробежек и симуляций. Карта района
        загружается из OpenStreetMap и OpenFreeMap.
      </small>
      <button className="primary" onClick={start}>
        Начать с геолокацией
      </button>
      <button className="textbtn" onClick={close}>
        Симуляция без GPS
      </button>
    </>
  )
}
type ProfileProps = {
  state: State
  mode: Mode
  busy: boolean
  save: (name: string, visible: boolean) => void
  remove: () => void
}
export function Profile({ state, mode, busy, save, remove }: ProfileProps) {
  const runs = state.history.filter((r) => r.status === 'done')
  const gps = mode === 'gps'
  return (
    <>
      <div className="guest-heading">
        <span>
          <Art kind="avatar" />
        </span>
        <div>
          <small>{gps ? 'Пробежки' : 'Симуляции'}</small>
          <span className="profile-score">
            <Trophy size={18} />
            <b>{profileScore(state.history)}</b> очков
          </span>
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
      {!staticDemo && (
        <small>Профиль привязан к браузеру и удаляется после 90 дней без активности.</small>
      )}
      <button className="textbtn danger" onClick={remove}>
        Удалить профиль
      </button>
    </>
  )
}
