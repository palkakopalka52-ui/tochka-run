import { useState } from 'react'
import { Search, Check } from 'lucide-react'
import { searchCities, type City } from '../cities.ts'

export function CityPicker({
  current,
  select,
  busy,
}: {
  current?: City
  select: (city: City) => void
  busy: boolean
}) {
  const [query, search] = useState('')
  const [limit, setLimit] = useState(60)
  const matches = searchCities(query)
  return (
    <>
      <label className="town-query">
        <Search size={19} />
        <input
          type="search"
          aria-label="Поиск города"
          placeholder="Город или регион"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            setLimit(60)
          }}
        />
      </label>
      <div className="town-list" key={query}>
        {matches.slice(0, limit).map((c) => (
          <button
            type="button"
            disabled={busy}
            key={c.lat + '-' + c.lon}
            aria-pressed={c === current}
            onClick={() => select(c)}
          >
            <span>
              {c.name}
              {c.region !== c.name && <small>{c.region}</small>}
            </span>
            {c === current && <Check size={18} />}
          </button>
        ))}
        {matches.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 60)}>
            Показать ещё
          </button>
        )}
        {!matches.length && <p>Город не найден</p>}
      </div>
      <small>Симуляция со старта в центре города.</small>
    </>
  )
}
