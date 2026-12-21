import { useState } from 'react'
import { Flame, Pencil, Route, Check } from 'lucide-react'
import { len } from './client.ts'

export type EnergySettings = { weight: number | null; setWeight: (kg: number | null) => void }

export function Energy({
  meters,
  settings,
  label,
}: {
  meters: number
  settings: EnergySettings
  label?: string
}) {
  const [editing, edit] = useState(false)
  const { weight, setWeight } = settings
  const kg = weight ?? 70
  return (
    <div className="energy">
      <div className="estimate">
        {label && (
          <div>
            <small>
              <Route size={16} /> {label}
            </small>
            <b>{len(meters)}</b>
          </div>
        )}
        <div>
          <small>
            <Flame size={16} /> Расход энергии
          </small>
          <b>≈ {Math.round((kg * meters) / 1000).toLocaleString('ru-RU')} ккал</b>
        </div>
      </div>
      <button className="edit-weight" onClick={() => edit(!editing)} aria-expanded={editing}>
        {weight === null ? 'Пример для ' : 'Расчёт для '}
        {kg.toLocaleString('ru-RU')} кг <Pencil size={13} />
      </button>
      {editing && (
        <form
          className="weight-input"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            const v = e.currentTarget.querySelector('input')!.valueAsNumber
            setWeight(Number.isFinite(v) ? v : null)
            edit(false)
          }}
        >
          <div>
            <label>
              Вес, кг{' '}
              <input
                type="number"
                step="0.1"
                min="1"
                max="500"
                inputMode="decimal"
                defaultValue={weight ?? ''}
                placeholder="70"
              />
            </label>
            <button type="submit" className="secondary small" aria-label="Применить вес">
              <Check size={18} />
            </button>
          </div>
          <small>
            Грубая оценка для бега по ровной поверхности. Темп и рельеф влияют на расход. Вес остаётся в
            памяти вкладки до перезагрузки. Очисти поле для возврата к примеру.
          </small>
        </form>
      )}
    </div>
  )
}
