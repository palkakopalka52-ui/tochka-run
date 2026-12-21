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
} from 'lucide-react'
import { openSlots } from '../town.ts'
import { centre, sites, width, height, cityScene } from './townScene.ts'
import './city.css'
import { Art } from './Art.tsx'
import { houseNames } from '../shared.ts'
import type { State, House } from '../shared.ts'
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
          Открыто домов{' '}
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
  const [preview, setPreview] = useState<number | null>(null)
  const unlocked = new Set(houses.map((h) => h.kind))
  const [choice, choose] = useState(select || houses.find((h) => h.slot === null)?.id || houses[0]?.id)
  const id = houses.some((h) => h.id === choice)
    ? choice
    : houses.find((h) => h.slot === null)?.id || houses[0]?.id
  const selected = houses.find((h) => h.id === id)
  const source = state.history.find((r) => r.id === selected?.runId)
  return (
    <div className="city-grid" ref={container}>
      <TownMap houses={houses} selected={selected} choose={choose} busy={busy} place={place} />
      <section className="panel box collection">
        <h2>
          Коллекция{' '}
          <small>
            {unlocked.size} из {houseNames.length} видов
          </small>
        </h2>
        {selected ? (
          <>
            <div className="home-detail">
              <button
                className="inspect-home"
                aria-haspopup="dialog"
                aria-label={'Рассмотреть дом · ' + houseNames[selected.kind]}
                onClick={() => setPreview(selected.kind)}
              >
                <Art kind="home" index={selected.kind} />
              </button>
              <div>
                <h3>{houseNames[selected.kind]}</h3>
                <span>
                  {source?.name} · {((source?.meters ?? 0) / 1000).toLocaleString('ru-RU')} км
                </span>
              </div>
            </div>

            {selected.slot !== null && (
              <button className="secondary" disabled={busy} onClick={() => place(id, null)}>
                <Warehouse size={18} /> Вернуть в коллекцию
              </button>
            )}
          </>
        ) : (
          <p>Нажми на дом, чтобы рассмотреть его поближе.</p>
        )}
        <div className="homes" aria-label="Дома в коллекции" role="group">
          {houses.map((h) => (
            <button
              key={h.id}
              className={h.id === id ? 'selected' : ''}
              aria-label={
                houseNames[h.kind] + (h.slot === null ? ' в коллекции' : ' · Участок ' + (h.slot + 1))
              }
              aria-pressed={h.id === id}
              onClick={() => {
                choose(h.id)
                const frame = container.current
                if (
                  frame &&
                  frame.getBoundingClientRect().top < 0 &&
                  matchMedia('(max-width:760px)').matches
                ) {
                  frame.scrollIntoView({
                    block: 'start',
                    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                      ? 'instant'
                      : 'smooth',
                  })
                }
              }}
            >
              <Art kind="home" index={h.kind} />
              {h.slot !== null && <Check size={14} />}
            </button>
          ))}
          {houseNames.map((name, i) =>
            unlocked.has(i) ? null : (
              <button
                key={name}
                className="catalog-item"
                title={name}
                aria-label={'Посмотреть ' + name + ' · ещё не открыто'}
                aria-haspopup="dialog"
                onClick={() => setPreview(i)}
              >
                <Art kind="home" index={i} />
                <LockKeyhole size={15} />
              </button>
            ),
          )}
        </div>
      </section>
      {preview !== null && (
        <Catalogue initial={preview} unlocked={unlocked} close={() => setPreview(null)} />
      )}
    </div>
  )
}

function Catalogue({
  initial,
  unlocked,
  close,
}: {
  initial: number
  unlocked: Set<number>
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
          {unlocked.has(index)
            ? 'Уже есть в твоей коллекции.'
            : 'За каждую пробежку до случайной точки ты получишь один из закрытых домов.'}
        </p>
      </div>
    </dialog>
  )
}

function TownMap({
  houses,
  selected,
  choose,
  busy,
  place,
}: {
  houses: House[]
  selected?: House
  choose: (id: string) => void
  busy: boolean
  place: (id: string, slot: number | null) => void
}) {
  const windowRef = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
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
    const far = active != null && (active >= 16 || zoom > 0 || taken.size > 6)
    if (far) centerMap(active)
    else if (active == null && taken.size > 5 && available.length) centerMap(available[0])
    else centerMap()
  }, [scale, sceneId])
  useLayoutEffect(() => {
    const canvas = screen.current!
    const before = previous.current
    const draw = cityScene(houses, sceneId, before, canvas)
    const changed = houses.find((h) => before.some((b) => b.id === h.id && b.slot !== h.slot))
    if (changed) {
      const slot = changed.slot
      setMessage(
        slot !== null
          ? 'Дом на участке ' + (slot + 1) + '. Доступно участков — ' + available.length + '.'
          : 'Дом снова в коллекции.',
      )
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
    const start = performance.now() / 1000
    draw(start, paused ? 2 : 0)
    if (paused) return
    let frame = 0,
      lastPaint = start
    function paint(ms: number) {
      const t = ms / 1000
      if (t - lastPaint > 1 / 20) {
        draw(t, t - start)
        lastPaint = t
      }
      frame = requestAnimationFrame(paint)
    }
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) frame = requestAnimationFrame(paint)
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [houses, sceneId, paused])
  useLayoutEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3000)
    return () => clearTimeout(timer)
  }, [message])
  const prompt = !selected
    ? 'Добеги до первой случайной точки, чтобы получить дом.'
    : !available.length
      ? 'Все участки заняты. Верни дом в коллекцию, чтобы освободить место.'
      : selected.slot === null
        ? houseNames[selected.kind] + '. Выбери участок на траве, чтобы поставить дом.'
        : houseNames[selected.kind] +
          ' · Участок ' +
          (selected.slot + 1) +
          '. Для переноса выбери участок на траве.'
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
            <canvas width={width} height={height} ref={screen} aria-hidden="true" className="pixel" />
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
              setZoom(0)
              centerMap()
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
        <small>Участки открываются вокруг домов. Карту можно двигать.</small>
      </div>
    </section>
  )
}
