import { useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
  Minus,
  Pause,
  Play,
  Plus,
  Scan,
  Warehouse,
  X,
  ZoomIn,
} from 'lucide-react'
import { openSlots } from '../town.ts'
import { rarity } from '../rewards.ts'
import { centre, sites, width, height, cityScene } from './townScene.ts'
import './city.css'
import { Art } from './Art.tsx'
import { len } from './client.ts'
import { houseNames } from '../shared.ts'
import type { State, House, Result } from '../shared.ts'

const finishDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})

function Rarity({ kind, compact }: { kind: number; compact?: boolean }) {
  const label = rarity(kind)
  return (
    <span className="home-rarity" data-rarity={label} aria-hidden={compact}>
      <i />
      {!compact && label}
    </span>
  )
}

function Finish({ source, house }: { source?: Result; house: House }) {
  return (
    <span className="home-source">
      {source ? (
        <>
          <span>{source.name}</span> · {len(source.meters)}
        </>
      ) : (
        'Место не сохранено'
      )}
      <span>
        {source && finishDate.format(source.ended) + ' · '}
        {house.slot === null ? 'В коллекции' : 'Участок ' + (house.slot + 1)}
      </span>
    </span>
  )
}

export function Banner({ homes, open }: { homes: House[]; open: () => void }) {
  const count = new Set(homes.map((h) => h.kind)).size
  const placed = homes.filter((h) => h.slot !== null).sort((a, b) => a.slot! - b.slot!)
  return (
    <button className="city-banner panel" onClick={open}>
      <Art kind="banner" homes={placed} />
      <span className="city-fade" />
      <span className="banner-info">
        <span className="h2">
          Мой город <ChevronRight size={22} />
        </span>
        <span>
          Открыто видов{' '}
          <b>
            {count} из {houseNames.length}
          </b>
        </span>
        <span className="progress">
          <span style={{ width: (100 * count) / houseNames.length + '%' }} />
        </span>
      </span>
    </button>
  )
}
export function City({
  state,
  select,
  place,
  busy,
}: {
  state: State
  select: string
  place: (id: string, slot: number | null) => void
  busy: boolean
}) {
  const { houses } = state
  const container = useRef<HTMLDivElement>(null)
  const currentCopy = useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const groups = houseNames.map((): House[] => [])
  for (const house of houses) groups[house.kind].push(house)
  const sources = new Map(state.history.map((run) => [run.id, run]))
  const first = houses.find((h) => h.slot === null) ?? houses[0]
  const [choice, choose] = useState(select || first?.id)
  const selected = houses.find((h) => h.id === choice) ?? first
  const copies = selected ? groups[selected.kind] : []

  function selectFromCollection(id: string) {
    choose(id)
    const frame = container.current
    if (frame && frame.getBoundingClientRect().top < 0 && matchMedia('(max-width:760px)').matches) {
      frame.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
  }

  // Selecting a plot can pick an older copy outside the visible part of the list.
  useLayoutEffect(() => {
    const row = currentCopy.current
    if (!row) return
    const list = row.parentElement!
    const bottom = row.offsetTop + row.offsetHeight
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
  }, [selected?.id, copies.length])

  return (
    <div className="city-grid" ref={container}>
      <TownMap
        houses={houses}
        selected={selected}
        choose={choose}
        busy={busy}
        place={place}
        covered={preview !== null}
      />
      <section className="panel box collection">
        <h2>
          Коллекция{' '}
          <small>
            {groups.filter((group) => group.length).length} из {houseNames.length} видов
          </small>
        </h2>
        {selected && (
          <>
            <div className="home-detail">
              <button
                className="inspect-home"
                aria-haspopup="dialog"
                aria-label={'Рассмотреть дом · ' + houseNames[selected.kind]}
                onClick={() => setPreview(selected.kind)}
              >
                <Art kind="home" index={selected.kind} />
                <ZoomIn size={17} aria-hidden="true" />
              </button>
              <div className="home-info">
                <h3>
                  {houseNames[selected.kind]}
                  {copies.length > 1 && <span> ×{copies.length}</span>}
                </h3>
                <Rarity kind={selected.kind} />
                {copies.length === 1 && <Finish house={selected} source={sources.get(selected.runId)} />}
              </div>
            </div>
            {copies.length > 1 && (
              <div className="home-copies" role="group" aria-label="Выбрать экземпляр">
                {copies.map((house, i) => (
                  <button
                    key={house.id}
                    ref={house.id === selected.id ? currentCopy : null}
                    aria-pressed={house.id === selected.id}
                    onClick={() => selectFromCollection(house.id)}
                  >
                    <span className="copy-number">{copies.length - i}</span>
                    <Finish house={house} source={sources.get(house.runId)} />
                    {house.id === selected.id && <Check size={18} />}
                  </button>
                ))}
              </div>
            )}
            {selected.slot !== null && (
              <button className="secondary" disabled={busy} onClick={() => place(selected.id, null)}>
                <Warehouse size={18} /> Вернуть в коллекцию
              </button>
            )}
          </>
        )}
        <div className="homes" aria-label="Дома в коллекции" role="group">
          {houseNames.map((name, kind) => {
            const group = groups[kind]
            const active = selected?.kind === kind
            const home = active ? selected : (group.find((h) => h.slot === null) ?? group[0])
            const amount = group.length
            const status =
              amount > 1
                ? ' · ×' + amount
                : home?.slot == null
                  ? ' в коллекции'
                  : ' · Участок ' + (home.slot + 1)
            return (
              <button
                key={kind}
                className={!home ? 'catalog-item' : active ? 'selected' : ''}
                title={name + ' · ' + rarity(kind)}
                aria-description={rarity(kind)}
                aria-label={home ? name + status : 'Посмотреть ' + name + ' · ещё не открыто'}
                aria-pressed={home ? active : undefined}
                aria-haspopup={home ? undefined : 'dialog'}
                onClick={() => (home ? selectFromCollection(home.id) : setPreview(kind))}
              >
                <Art kind="home" index={kind} />
                <Rarity kind={kind} compact />
                {amount > 1 && <span className="home-count">×{amount}</span>}
                {!home ? (
                  <LockKeyhole size={15} />
                ) : (
                  group.some((h) => h.slot !== null) && <Check size={14} />
                )}
              </button>
            )
          })}
        </div>
      </section>
      {preview !== null && (
        <Catalogue initial={preview} groups={groups} close={() => setPreview(null)} />
      )}
    </div>
  )
}

function Catalogue({
  initial,
  groups,
  close,
}: {
  initial: number
  groups: House[][]
  close: () => void
}) {
  const [index, setIndex] = useState(initial)
  const ref = useRef<HTMLDialogElement>(null)
  const advance = (delta: number) => setIndex((i) => (i + houseNames.length + delta) % houseNames.length)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className="catalogue"
      ref={ref}
      aria-labelledby="catalogue-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') advance(1)
        if (e.key === 'ArrowLeft') advance(-1)
      }}
    >
      <div className="catalogue-scene">
        <Art kind="postcard" index={index} />
        <button className="catalogue-close" aria-label="Закрыть" onClick={close}>
          <X size={20} />
        </button>
        <button aria-label="Предыдущий дом" onClick={() => advance(-1)}>
          <ChevronLeft />
        </button>
        <button aria-label="Следующий дом" onClick={() => advance(1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="catalogue-desc" aria-live="polite">
        <small>
          {index + 1} из {houseNames.length}
        </small>
        <h2 id="catalogue-title">{houseNames[index]}</h2>
        <p>
          <Rarity kind={index} />
          {groups[index].length ? 'В коллекции' : 'Нет в коллекции'}
          {groups[index].length > 1 && ' ×' + groups[index].length}
        </p>
      </div>
    </dialog>
  )
}

function TownMap({
  covered,
  houses,
  selected,
  choose,
  busy,
  place,
}: {
  covered: boolean
  houses: House[]
  selected?: House
  choose: (id: string) => void
  busy: boolean
  place: (id: string, slot: number | null) => void
}) {
  const windowRef = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const ground = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  const scene = useRef<{ draw: ReturnType<typeof cityScene>; elapsed: number } | null>(null)
  const resetView = useRef(false)
  const previous = useRef(houses)
  const [zoom, setZoom] = useState(0)
  const [scale, setScale] = useState(1)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [message, setMessage] = useState('')
  const drag = useRef({ x: 0, y: 0, left: 0, top: 0, active: false, moved: false })
  const taken = new Map<number, House>()
  for (const h of houses) if (h.slot !== null) taken.set(h.slot, h)
  const available = openSlots([...taken.keys()])
  const active = selected?.slot
  const sceneId = selected?.id || ''
  const centerMap = (slot?: number | null) => {
    const node = windowRef.current!
    const point = slot === undefined || slot === null ? centre : sites[slot]
    node.scrollTo({
      left: point.x * scale - node.clientWidth / 2,
      top: (point.y - 7) * scale - node.clientHeight / 2,
    })
  }
  useLayoutEffect(() => {
    const node = windowRef.current!
    const onResize = () =>
      setScale(Math.max(node.clientHeight / height, Math.max(1, node.clientWidth / 389) * 1.3 ** zoom))
    onResize()
    const observer = new ResizeObserver(onResize)
    observer.observe(node)
    return () => observer.disconnect()
  }, [zoom])
  useLayoutEffect(() => {
    if (resetView.current) {
      centerMap()
      resetView.current = false
      return
    }
    const far = active != null && (active >= 16 || zoom > 0 || taken.size > 6)
    if (far) centerMap(active)
    else if (active == null && taken.size > 5 && available.length) centerMap(available[0])
    else centerMap()
  }, [scale, sceneId])
  useLayoutEffect(() => setMessage(''), [sceneId])
  useLayoutEffect(() => {
    const canvas = screen.current!
    const before = previous.current
    const draw = cityScene(houses, sceneId, before, canvas, ground.current!)
    const oldSlots = new Map(before.map((h) => [h.id, h.slot]))
    const changed = houses.find((h) => oldSlots.has(h.id) && oldSlots.get(h.id) !== h.slot)
    if (changed) {
      const slot = changed.slot
      setMessage(slot !== null ? 'Готово · Участок ' + (slot + 1) : 'Дом снова в коллекции.')
      if (slot !== null) {
        const { x, y } = sites[slot],
          node = windowRef.current!
        const left = x * scale - node.scrollLeft,
          top = y * scale - node.scrollTop
        if (Math.min(left, node.clientWidth - left, top, node.clientHeight - top) < 65 * scale)
          centerMap(changed.slot)
      }
    }
    previous.current = houses
    const elapsed = paused ? 2 : 0
    scene.current = { draw, elapsed }
    draw(clock.current, elapsed)
  }, [houses, sceneId])
  // Opening a card or pausing traffic should not build the city from scratch.
  useLayoutEffect(() => {
    if (paused || covered) return
    const canvas = screen.current!
    let frame = 0,
      last = 0,
      next = 0
    function paint(ms: number) {
      // Cap high-refresh displays at 60 fps. Keep the fractional remainder
      // so small RAF scheduling variations do not halve the actual rate.
      const dt = ms - last
      if (ms + 0.5 >= next) {
        const delta = last ? Math.min(dt, 75) / 1000 : 0
        const current = scene.current!
        current.elapsed += delta
        clock.current += delta
        current.draw(clock.current, current.elapsed)
        last = ms
        next = Math.max(next + 1000 / 60, ms + 1000 / 120)
      }
      frame = requestAnimationFrame(paint)
    }
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      last = next = 0
      if (entry.isIntersecting) frame = requestAnimationFrame(paint)
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [covered, paused])
  useLayoutEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3000)
    return () => clearTimeout(timer)
  }, [message])
  const prompt = !selected
    ? 'Первый дом ждёт на финише случайного забега.'
    : !available.length
      ? 'Все участки заняты. Верни дом в коллекцию.'
      : selected.slot === null
        ? 'Выбери участок на траве'
        : 'Выбери новый участок'
  return (
    <section className="town-frame panel" aria-label="Карта города">
      <div className="town-map village">
        <div
          className="scene-viewport"
          ref={windowRef}
          tabIndex={0}
          role="group"
          aria-label="Передвигай карту стрелками или перетаскиванием"
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0) return
            const v = e.currentTarget
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              left: v.scrollLeft,
              top: v.scrollTop,
              active: true,
              moved: false,
            }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d.active || e.pointerType !== 'mouse' || !e.buttons) return
            const dx = e.clientX - d.x,
              dy = e.clientY - d.y
            if (!d.moved && Math.hypot(dx, dy) < 5) return
            d.moved = true
            e.currentTarget.setPointerCapture(e.pointerId)
            e.currentTarget.scrollTo(d.left - dx, d.top - dy)
          }}
          onPointerUp={() => {
            drag.current.active = false
          }}
          onPointerCancel={() => {
            drag.current.active = false
          }}
          onClickCapture={(e) => {
            if (
              drag.current.moved &&
              e.detail > 0 &&
              e.nativeEvent instanceof PointerEvent &&
              e.nativeEvent.pointerType === 'mouse'
            )
              e.stopPropagation()
          }}
        >
          <div className="scene-plane" style={{ width: width * scale, height: height * scale }}>
            <canvas
              width={width * 2}
              height={height * 2}
              ref={ground}
              aria-hidden="true"
              className="pixel"
            />
            <canvas
              width={width * 2}
              height={height * 2}
              ref={screen}
              aria-hidden="true"
              className="pixel"
            />
            {sites.map(({ x, y }, i) => {
              const h = taken.get(i)
              if (!h && !available.includes(i)) return null
              return (
                <button
                  key={i}
                  style={{
                    left: x * scale,
                    top: (y - (h ? 10 : 0)) * scale,
                    width: Math.min(43 * scale, Math.max(42, scale * 35)),
                    height: Math.min(36 * scale, Math.max(42, scale * (h ? 34 : 27))),
                    zIndex: h ? 2 : 1,
                  }}
                  disabled={busy || (!h && !selected)}
                  className={'plot' + (h ? ' built' : '') + (h?.id === sceneId ? ' selected' : '')}
                  aria-label={
                    h ? houseNames[h.kind] + ' на участке ' + (i + 1) : 'Свободный участок ' + (i + 1)
                  }
                  title={
                    h ? houseNames[h.kind] + ' · Участок ' + (i + 1) : 'Свободный участок ' + (i + 1)
                  }
                  onClick={() => {
                    if (h) {
                      choose(h.id)
                      setMessage('')
                    } else if (selected) place(selected.id, i)
                  }}
                >
                  {!h && (
                    <span>
                      <Plus size={18} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
        <div className="village-tools">
          <button
            aria-label="Приблизить город"
            disabled={zoom >= 3}
            onClick={() => setZoom((z) => z + 1)}
          >
            <Plus />
          </button>
          <button
            aria-label="Отдалить город"
            disabled={zoom <= -2}
            onClick={() => setZoom((z) => z - 1)}
          >
            <Minus />
          </button>
          <button
            aria-label="Показать центр города"
            onClick={() => {
              if (zoom === 0) centerMap()
              else {
                resetView.current = true
                setZoom(0)
              }
            }}
          >
            <Scan />
          </button>
        </div>
        <button
          className="village-motion"
          aria-label={paused ? 'Включить анимацию' : 'Остановить анимацию'}
          onClick={() => setPaused((v) => !v)}
        >
          {paused ? <Play /> : <Pause />}
        </button>
        <div className="village-count">
          <strong>{taken.size} из 64</strong> участков
        </div>
      </div>
      <div className="village-help" role="status">
        <span>{message || prompt}</span>
      </div>
    </section>
  )
}
