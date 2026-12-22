import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Crosshair,
  MapPinHouse,
  Undo2,
  Minus,
  Plus,
  MapPin,
  ChevronDown,
  Maximize,
  Minimize,
  LocateFixed,
  LoaderCircle,
} from 'lucide-react'
import { len } from './client.ts'
import { inArea, limits, minimum, distance, precise } from '../shared.ts'
import type { Point, Sample, Active, WalkingRoute } from '../shared.ts'
import { Art } from './Art.tsx'

const xy = (p: Point) => L.latLng(p.lat, p.lon)
type Tile = { paths: Record<string, string>; names: [string, number, number, number, number][] }
type Geo = Record<string, Tile>
let source: Promise<Geo> | undefined
function load() {
  return (source ??= fetch(import.meta.env.BASE_URL + 'map/rostov.gz')
    .then(async (res) => {
      if (!res.body || !res.ok) throw Error()
      return (await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json()) as Geo
    })
    .catch((e) => {
      source = undefined
      throw e
    }))
}
const labels: [string, number, number, string?][] = [
  ['Парк Горького', 47.2233, 39.7091, 'park'],
  ['Парк Революции', 47.231, 39.743, 'park'],
  ['Ростов Арена', 47.209, 39.737],
  ['Д о н', 47.2122, 39.719, 'river'],
  ['Д о н', 47.2225, 39.77, 'river'],
  ['Левобережный парк', 47.21, 39.725, 'park'],
  ['Зелёный остров', 47.209, 39.786, 'park'],
  ['Театральная пл.', 47.2276, 39.7436],
  ['Парк 1 Мая', 47.2278, 39.738, 'park'],
  ['Парк Строителей', 47.2299, 39.7014, 'park'],
  ['Парк ДГТУ', 47.2408, 39.7106, 'park'],
  ['Парк Островского', 47.2438, 39.762, 'park'],
  ['Ботанический сад', 47.2341, 39.6607, 'park'],
  ['Зоопарк', 47.256, 39.667, 'park'],
  ['Ростов-Главный', 47.2184, 39.6908],
  ['Нахичевань', 47.231, 39.77],
  ['Западный', 47.219, 39.63],
  ['Чкаловский', 47.282, 39.766],
  ['Северный', 47.296, 39.714],
  ['Каменка', 47.262, 39.692],
  ['Темерник', 47.291, 39.78],
  ['Батайск', 47.139, 39.743],
  ['Аксай', 47.265, 39.865],
]
const paints: [string, string, number?][] = [
  ['industrial', '#e3e3e5'],
  ['green', '#cbe6bb'],
  ['forest', '#b7dfac'],
  ['waterway', '#9dcff2', 1.8],
  ['water', '#a2d4f4'],
  ['path', '#fafaf9', 0.85],
  ['service', '#fdfdfc', 1.75],
  ['minor', '#fff', 3.6],
  ['rail', '#c6c7ca', 1.6],
  ['tertiary', '#d5d6d6', 6.5],
  ['main', '#cfd0cd', 9],
  ['tertiary', '#fff', 5.3],
  ['main', '#fffdf9', 7.4],
]
// Coordinates in our extract are local to 4096-unit tiles at zoom 13.
// Draw the visible tiles only. Leaflet handles all projection and gestures.
function paint(c: CanvasRenderingContext2D, map: L.Map, data: Geo) {
  const z = map.getZoom(),
    origin = map.getPixelBounds().min!,
    { x: w, y: h } = map.getSize()
  const s = 256 * 2 ** (z - 13),
    scale = s / 4096,
    ratio = Math.min(devicePixelRatio, 2)
  c.canvas.width = w * ratio
  c.canvas.height = h * ratio
  c.canvas.style.width = w + 'px'
  c.canvas.style.height = h + 'px'
  c.scale(ratio, ratio)
  L.DomUtil.setPosition(c.canvas, map.containerPointToLayerPoint([0, 0]))
  c.fillStyle = '#edeeef'
  c.fillRect(0, 0, w, h)
  const streets: Tile['names'] = []
  for (let i = Math.floor(origin.x / s); i <= (origin.x + w) / s; i++)
    for (let j = Math.floor(origin.y / s); j <= (origin.y + h) / s; j++) {
      const tile = data[i + '-' + j]
      if (!tile) continue
      const x = i * s - origin.x,
        y = j * s - origin.y
      c.save()
      c.translate(x, y)
      c.beginPath()
      c.rect(-0.5, -0.5, s + 1, s + 1)
      c.clip()
      c.scale(scale, scale)
      for (const [key, color, weight] of paints) {
        if (!tile.paths[key] || (z < 12.5 && ['path', 'service'].includes(key))) continue
        const path = new Path2D(tile.paths[key])
        if (weight) {
          c.lineWidth = (weight * Math.min(2, s / 380)) / scale
          c.strokeStyle = color
          c.lineJoin = 'round'
          c.lineCap = 'round'
          c.stroke(path)
        } else {
          c.fillStyle = color
          c.fill(path)
        }
      }
      c.restore()
      for (const [name, a, b, angle, big] of tile.names)
        if (a >= 0 && b >= 0 && a < 4096 && b < 4096)
          streets.push([name, x + a * scale, y + b * scale, angle, big])
    }
  const taken: [number, number, number, number][] = []
  function label(name: string, x: number, y: number, angle: number, kind: string) {
    const font =
      kind === 'river'
        ? 'italic bold 16px'
        : kind === 'area'
          ? 'bold 14px'
          : kind === 'street'
            ? '11px'
            : 'bold 12px'
    c.font = font + ' Arial, sans-serif'
    const length = c.measureText(name).width / 2
    const dx = Math.abs(Math.cos(angle)) * length + 6,
      dy = Math.abs(Math.sin(angle)) * length + 10
    if (
      x < -10 ||
      y < 0 ||
      x > w + 10 ||
      y > h ||
      taken.some(([a, b, l, t]) => Math.abs(a - x) < l + dx && Math.abs(b - y) < t + dy)
    )
      return
    taken.push([x, y, dx, dy])
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineWidth = 3
    c.strokeStyle = 'rgba(255,255,255,.92)'
    c.lineJoin = 'round'
    c.strokeText(name, 0, 0)
    c.fillStyle =
      kind === 'park'
        ? '#478049'
        : kind === 'river'
          ? '#4688b4'
          : kind === 'street'
            ? '#81848c'
            : '#6a727f'
    c.fillText(name, 0, 0)
    c.restore()
  }
  for (const [name, lat, lon, kind] of labels) {
    if ((z < 12.6 && kind === 'park') || (z < 12.8 && name.includes(' ') && kind !== 'river')) continue
    const p = map.latLngToContainerPoint([lat, lon])
    label(name, p.x, p.y, kind === 'river' ? -0.22 : 0, kind ?? 'area')
  }
  if (z > 12)
    for (const [name, x, y, angle, big] of streets.sort((a, b) => b[4] - a[4]))
      if ((big || z > 13.3) && Math.abs(angle) < 1.5) label(name, x, y, angle, 'street')
}
type Props = {
  level: number
  origin: Point
  active: Active | null
  custom: boolean
  points: Point[]
  town: string
  simulation: boolean
  centerRequest: number
  locating: boolean
  disabled: boolean
  focus?: Point
  locate: () => void
  accuracy?: number
  plan?: WalkingRoute | null
  selected: boolean
  undo: () => void
  routeError?: string
  simulated?: number
  samples: Sample[]
  add: (p: Point) => void
  location: () => void
}
function positionAlong(path: Point[], meters: number) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      d = distance(a, b)
    if (d > 0 && meters <= d)
      return { lat: a.lat + ((b.lat - a.lat) * meters) / d, lon: a.lon + ((b.lon - a.lon) * meters) / d }
    meters -= d
  }
  return path.at(-1)!
}

export function RunMap({
  level,
  origin,
  active,
  custom,
  points,
  town,
  simulation,
  centerRequest,
  locating,
  disabled,
  focus,
  locate,
  accuracy,
  samples,
  add,
  location,
  plan,
  selected,
  simulated,
  undo,
  routeError,
}: Props) {
  const dom = useRef<HTMLDivElement>(null),
    base = useRef<HTMLCanvasElement>(null),
    player = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map>()
  const [loaded, markLoaded] = useState(false)
  const [error, setError] = useState(false),
    [full, setFull] = useState(false)
  const [size, resize] = useState(0),
    [reset, recenter] = useState(0)
  const current = useRef({ custom, add })
  current.current = { custom, add }
  const start = active?.start ?? origin
  const route = active?.points ?? plan?.stops ?? points
  const local = inArea(start) && route.every(inArea)
  const here =
    simulated !== undefined && plan ? positionAlong(plan.path, simulated) : (samples.at(-1) ?? start)
  function view() {
    if (!map) return
    const { x, y } = map.getSize(),
      p = xy(start),
      r = limits[level]
    if (active || (custom && points.length)) {
      map.fitBounds(L.latLngBounds([p, ...route.map(xy), ...(plan?.path ?? []).map(xy)]), {
        paddingTopLeft: [Math.min(65, x * 0.16), Math.min(78, Math.max(42, y * 0.27))],
        paddingBottomRight: [Math.min(65, x * 0.16), Math.min(78, y * 0.27)],
        maxZoom: 15,
        animate: false,
      })
      return
    }
    if (custom) {
      map.setView(p, 14, { animate: false })
      return
    }
    const diameter = Number.isFinite(r) ? 2 * r : 30000
    const target = Math.min(x - 82, y - (y < 370 ? 64 : 94))
    const zoom = Math.log2((target * 40075016.68 * Math.cos((p.lat * Math.PI) / 180)) / (diameter * 256))
    if (level === 3 && local) {
      map.fitBounds(
        [
          [47.18, 39.55],
          [47.33, 39.86],
        ],
        { padding: [26, 36], animate: false },
      )
      return
    }
    map.setView(p, Math.max(8, Math.min(16, zoom)), { animate: false })
  }
  useLayoutEffect(() => {
    const m = L.map(dom.current!, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.01,
      zoomDelta: 0.5,
      minZoom: 7,
      touchZoom: true,
      maxZoom: 16,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      scrollWheelZoom: false,
    })
    m.setView(xy(start), 13)
    m.getPane('tilePane')!.append(base.current!)
    const ro = new ResizeObserver(() => {
      m.invalidateSize({ pan: false })
      resize((i) => i + 1)
    })
    ro.observe(dom.current!)
    m.on('click', (e) => {
      if (current.current.custom) current.current.add({ lat: e.latlng.lat, lon: e.latlng.lng })
    })
    const enter = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && current.current.custom) {
        const p = m.getCenter()
        current.current.add({ lat: p.lat, lon: p.lng })
      }
    }
    const node = dom.current!
    const preventPageZoom = (event: Event) => event.preventDefault()
    node.addEventListener('gesturestart', preventPageZoom, { passive: false })
    node.addEventListener('gesturechange', preventPageZoom, { passive: false })
    node.addEventListener('keydown', enter)
    setMap(m)
    return () => {
      ro.disconnect()
      node.removeEventListener('gesturestart', preventPageZoom)
      node.removeEventListener('gesturechange', preventPageZoom)
      node.removeEventListener('keydown', enter)
      m.remove()
    }
  }, [])
  useEffect(() => {
    if (!map) return
    markLoaded(false)
    setError(false)
    base.current!.hidden = !local
    if (!local) {
      const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        updateWhenIdle: true,
        referrerPolicy: 'strict-origin',
      })
      let any = false
      layer.on('tileload', () => {
        any = true
        markLoaded(true)
        setError(false)
      })
      layer.on('load', () => {
        if (!any) setError(true)
      })
      layer.addTo(map)
      return () => {
        layer.off()
        layer.remove()
      }
    }
    let alive = true
    let draw: () => void
    load()
      .then((data) => {
        if (!alive) return
        setError(false)
        draw = () => paint(base.current!.getContext('2d')!, map, data)
        map.on('zoom moveend resize', draw)
        draw()
        markLoaded(true)
      })
      .catch(() => setError(true))
    return () => {
      alive = false
      if (draw) map.off('zoom moveend resize', draw)
    }
  }, [map, reset, local])
  useLayoutEffect(() => {
    // Switching fullscreen changes the map bounding box before ResizeObserver runs.
    // Apply the new projection synchronously, including for the very first tap.
    if (map) {
      map.setMaxBounds(
        local
          ? [
              [47.1, 39.43],
              [47.37, 39.99],
            ]
          : [
              [-85, -180],
              [85, 180],
            ],
      )
      map.setMinZoom(local ? 10.55 : 7)
    }
    map?.invalidateSize({ pan: false, animate: false })
    view()
  }, [
    map,
    local,
    full,
    centerRequest,
    active?.id,
    level,
    start.lat,
    start.lon,
    custom,
    size,
    reset,
    selected,
    selected ? plan : null,
  ])
  const lastFocus = useRef<Point | undefined>(undefined)
  useLayoutEffect(() => {
    if (map && focus && focus !== lastFocus.current) {
      lastFocus.current = focus
      map.setView(xy(focus), 16, { animate: false })
    }
  }, [map, focus])
  useEffect(() => {
    if (!map) return
    const group = L.layerGroup().addTo(map)
    const p = xy(start)
    if (!active && !custom) {
      const stroke = {
        weight: 2.5,
        color: '#ff5a19',
        dashArray: '8 7',
        fillOpacity: 0.085,
        interactive: false,
      }
      if (level < 3) {
        const r = limits[level]
        L.circle(p, { ...stroke, radius: r }).addTo(group)
        const offset = map.getSize().x < 560 ? 0.66 : 0
        L.marker(
          [
            p.lat + (r * Math.cos(offset)) / 111195,
            p.lng + (r * Math.sin(offset)) / (111195 * Math.cos((p.lat * Math.PI) / 180)),
          ],
          {
            interactive: false,
            keyboard: false,
            icon: L.divIcon({ className: 'radius', iconSize: [68, 28], html: String(r / 1000) + ' км' }),
          },
        ).addTo(group)
      }
      L.circle(p, {
        radius: minimum,
        color: '#8b8782',
        opacity: 0.8,
        weight: 1.55,
        dashArray: '4 5',
        fillColor: '#ffffff',
        fillOpacity: 0.46,
        interactive: false,
      }).addTo(group)
    } else {
      if (plan) {
        const path = plan.path.map(xy)
        L.polyline(path, { color: '#fff', weight: 9, interactive: false, smoothFactor: 0.2 }).addTo(
          group,
        )
        L.polyline(path, {
          color: '#fc5015',
          weight: 5,
          interactive: false,
          smoothFactor: 0.2,
          className: 'walk-line',
        }).addTo(group)
      }
      route.forEach((g, i) =>
        L.marker(xy(g), {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: 'finish-pin',
            iconSize: [32, 32],
            html: '<span>' + (i + 1) + '</span>',
          }),
        }).addTo(group),
      )
    }
    if (accuracy && !precise(accuracy))
      L.circle(p, {
        radius: accuracy,
        color: '#2678ee',
        weight: 1.5,
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(group)
    L.circleMarker(p, {
      radius: 9,
      fillColor: '#ff5314',
      fillOpacity: 1,
      weight: 3,
      color: 'white',
      className: 'start-dot',
      interactive: false,
    }).addTo(group)
    return () => {
      group.remove()
    }
  }, [map, level, active, custom, points, start.lat, start.lon, size, plan, accuracy])
  useEffect(() => {
    if (!map) return
    const position = xy(here)
    const move = () => {
      const q = map.latLngToContainerPoint(position)
      player.current!.style.transform =
        'translate(' + Math.round(q.x - 24) + 'px,' + Math.round(q.y - 60) + 'px)'
    }
    move()
    map.on('move', move)
    return () => {
      map.off('move', move)
    }
  }, [map, start.lat, start.lon, samples, size, simulated, plan])
  useEffect(() => {
    if (!map || !samples.length) return
    const group = L.layerGroup().addTo(map)
    L.polyline(samples.map(xy), { color: '#2678ee', weight: 4 }).addTo(group)
    L.circleMarker(xy(samples.at(-1)!), {
      radius: 8,
      color: 'white',
      weight: 3,
      fillColor: '#2678ee',
      fillOpacity: 1,
    }).addTo(group)
    return () => {
      group.remove()
    }
  }, [map, samples])
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') setFull(false)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const positionLabel = locating
    ? 'Отменить поиск'
    : active
      ? 'Приблизить бегуна'
      : simulation
        ? 'В центр города'
        : 'Где я'
  return (
    <section
      aria-label={'Карта · ' + town}
      className={
        'map-panel panel' + (full ? ' fullscreen' : '') + (active || custom ? ' with-route' : '')
      }
    >
      <div
        ref={dom}
        className={'map' + (custom ? ' edit' : '')}
        aria-label="Карта. Стрелки перемещают карту, Enter добавляет точку в свой маршрут."
      />
      <canvas ref={base} className="cartography" />
      <div ref={player} className="player">
        <Art kind="runner" />
      </div>
      {!active &&
        (simulation ? (
          <button className="map-town floating" disabled={disabled} onClick={location}>
            <MapPin size={18} />
            <span>{town}</span>
            <ChevronDown size={16} />
          </button>
        ) : (
          <div className="map-town floating current-town">
            <MapPin size={18} />
            <span>{town}</span>
          </div>
        ))}
      <button
        className="floating expand"
        aria-label={full ? 'Свернуть карту' : 'Развернуть карту'}
        onClick={() => setFull(!full)}
      >
        {full ? <Minimize /> : <Maximize />}
      </button>
      <div className="floating zoom">
        <button aria-label="Приблизить" onClick={() => map?.zoomIn(0.5)}>
          <Plus />
        </button>
        <button aria-label="Отдалить" onClick={() => map?.zoomOut(0.5)}>
          <Minus />
        </button>
      </div>
      <button
        className="floating locate"
        aria-label={positionLabel}
        title={positionLabel}
        disabled={disabled && !locating}
        onClick={() => {
          if (locating) locate()
          else if (active) map?.setView(xy(here), 16, { animate: false })
          else if (simulation && (custom || level === 3)) map?.setView(xy(start), 14, { animate: false })
          else if (simulation) view()
          else locate()
        }}
      >
        {locating ? (
          <LoaderCircle className="spin" />
        ) : simulation && !active ? (
          <MapPinHouse />
        ) : (
          <LocateFixed />
        )}
      </button>
      {custom && <Crosshair className="center-target" size={22} />}
      {!error && !loaded && (
        <div role="status" className="loading-map">
          Загружаем карту…
        </div>
      )}
      {error && (
        <button className="floating map-error" onClick={() => recenter((i) => i + 1)}>
          Загрузить карту ещё раз
        </button>
      )}
      {full && custom && (
        <div className="floating full-edit">
          {plan
            ? len(plan.meters)
            : !points.length
              ? 'Выбери финиш'
              : routeError
                ? 'Нет пути. Выбери улицу'
                : 'Строим…'}
          <button disabled={!points.length} aria-label="Убрать точку на карте" onClick={undo}>
            <Undo2 size={19} />
          </button>
        </div>
      )}
      <div className="credits">
        <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{' '}
        ·{' '}
        <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
          © OpenMapTiles
        </a>{' '}
        ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap
        </a>
      </div>
    </section>
  )
}
