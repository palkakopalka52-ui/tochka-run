import { nearestCity, cities, rostov, type City as Town } from '../cities.ts'
import { CityPicker } from './CityPicker.tsx'
import { scoreChange, rarity } from '../rewards.ts'
import { Profile, Welcome } from './Guest.tsx'
import { openMiniApp, openLocationSettings, telegramGPS } from './telegram.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Route as RouteIcon,
  MapPinned,
  ChevronDown,
  Clock3,
  History,
  Building2,
  Trophy,
  Dices,
  Flag,
  Plus,
  Undo2,
  Trash2,
  X,
  CircleHelp,
  Play,
  Navigation,
  LocateFixed,
  LoaderCircle,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import { RunMap } from './Map.tsx'
import { api, km, len, time } from './client.ts'
import { Ranking, HistoryPage, Stats } from './Results.tsx'
import { Energy } from './Energy.tsx'
import { useWalking } from './useWalking.ts'
import { staticDemo } from './client.ts'
import { Trip } from './Trip.tsx'
import { Art } from './Art.tsx'
import { City, Banner } from './City.tsx'
import { locate, useTracker, type StartFix } from './useTracker.ts'
import {
  accuracyText,
  checkTrack,
  levels,
  limits,
  localAccuracy,
  houseNames,
  distance,
  inArea,
  validPoint,
  precise,
} from '../shared.ts'
import type { State, Result, Mode, Point } from '../shared.ts'

const nav = [
  ['run', 'Пробежка', RouteIcon],
  ['city', 'Мой город', Building2],
  ['ranking', 'Рейтинг', Trophy],
  ['history', 'История', History],
] as const
const errorText = (e: unknown) =>
  e instanceof TypeError
    ? 'Нет связи с сервером. Проверь интернет и повтори.'
    : e instanceof Error
      ? e.message
      : 'Повтори действие.'
function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector('h2')?.focus({ preventScroll: true })
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <div className="row">
          <h2 id="modal-title" tabIndex={-1}>
            {title}
          </h2>
          <button className="plain" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
const paths = () => nav.find(([id]) => location.hash === '#' + id)?.[0] ?? 'run'
const welcomeKey = 'tochka-run:intro-seen'
const modeKey = staticDemo ? 'tochka-run:mode' : 'rq-mode'
const titles = {
  welcome: 'Добро пожаловать в Точку',
  help: 'Как это работает',
  city: 'Город для симуляции',
  profile: 'Профиль',
  remove: 'Удалить профиль?',
  decline: 'Отказаться от точки?',
  cancel: 'Отменить маршрут?',
  reward: 'Финиш!',
  stop: 'Остановить запись?',
  deleteRoute: 'Удалить маршрут?',
}
const noPoints: Point[] = []
const cityKey = modeKey + ':city'
const manualKey = modeKey + ':manual'
type Draft = { custom: boolean; points: Point[]; title: string; routeId: string; town: Town }
const gpsPolicy = staticDemo ? 'local' : 'ranked'
function App() {
  const [page, setPage] = useState(paths),
    [mode, modeSet] = useState<Mode>(localStorage.getItem(modeKey) === 'gps' ? 'gps' : 'demo')
  const [state, setState] = useState<State>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [modal, show] = useState<keyof typeof titles | null>(null)
  const [level, pick] = useState(0),
    [custom, toggle] = useState(false),
    [points, setPoints] = useState<Point[]>([]),
    [title, setTitle] = useState(''),
    [routeId, selectRoute] = useState('')
  const [gps, position] = useState<StartFix>(),
    [search, setSearch] = useState<{ native: boolean; message: string }>(),
    [home, selectHome] = useState(''),
    [finished, done] = useState<Result>()
  const [town, setTown] = useState(
    () => cities.find((c) => c.name + '|' + c.region === localStorage.getItem(cityKey)) ?? rostov,
  )
  const drafts = useRef<Partial<Record<Mode, Draft>>>({})
  const [centerRequest, recenter] = useState(0)
  const [focus, focusOn] = useState<Point>()
  const [gpsIssue, setGpsIssue] = useState(false)
  const origin = useMemo(
    () => (mode === 'gps' && gps ? gps.point : { lat: town.lat, lon: town.lon }),
    [mode, gps, town],
  )
  const active = state?.active ?? null
  const marker = active?.start ?? origin
  const townName = useMemo(() => {
    const nearest = nearestCity(marker)
    return distance(nearest, marker) > 45000 ? 'Моя локация' : nearest.name
  }, [marker])
  const [weight, setWeight] = useState<number | null>(null)
  const settings = { weight, setWeight }
  const selectedRoute = state?.routes.find((r) => r.id === routeId)
  const waypoints = custom && !active ? (selectedRoute?.points ?? points) : noPoints
  const missingGPS = mode === 'gps' && !active && !gps
  const needsStart = mode === 'gps' && (!gps || gps.previewOnly)
  const preview = useWalking(origin, needsStart ? noPoints : waypoints)
  const [viaTelegram, setViaTelegram] = useState(
    () => telegramGPS() && localStorage.getItem('tochka-run:source') !== 'browser',
  )
  const tr = useTracker(active, mode, viaTelegram, gpsPolicy)
  const recording = tr.running || tr.frozen
  const lock = useRef(false)
  const pendingSimulation = useRef(false)
  const locating = useRef<AbortController | null>(null)
  async function findStart(native = viaTelegram) {
    const request = new AbortController()
    locating.current = request
    const report = (message: string) => setSearch({ native, message })
    report('Ищем сигнал GPS…')
    try {
      return await locate(native, gpsPolicy, report, request.signal)
    } finally {
      locating.current = null
      setSearch(undefined)
    }
  }
  useEffect(() => () => locating.current?.abort(), [])
  function close() {
    if (!lock.current || locating.current) {
      locating.current?.abort()
      if (modal === 'welcome') {
        localStorage.setItem(welcomeKey, '1')
        localStorage.setItem(manualKey, '1')
      }
      show(null)
      setError('')
    }
  }
  function go(id: string) {
    location.hash = id
    window.scrollTo(0, 0)
    close()
  }
  useEffect(() => {
    const change = () => {
      setPage(paths())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    if (!recording) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [recording])
  async function perform(fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(errorText(e))
    } finally {
      setBusy(false)
      lock.current = false
      if (pendingSimulation.current) {
        pendingSimulation.current = false
        simulate()
      }
    }
  }
  function setProfile(next: Mode, s: State, city?: Town) {
    modeSet(next)
    localStorage.setItem(modeKey, next)
    setState(s)
    selectHome('')
    if (next !== mode) {
      // A route drawn for one start must never be reassigned to another mode.
      drafts.current[mode] = { custom, points, title, routeId, town }
      const draft = drafts.current[next]
      const restore = !s.active && draft && (!city || draft.town === city) ? draft : undefined
      toggle(restore?.custom ?? false)
      setPoints(restore?.points ?? [])
      selectRoute(restore?.routeId ?? '')
      setTitle(restore?.title ?? '')
    }
  }
  async function detect(native = viaTelegram, zoom = true) {
    if (locating.current) {
      locating.current.abort()
      return
    }
    await perform(async () => {
      setGpsIssue(false)
      try {
        const s = await api<State>('state?mode=gps')
        const fix = s.active ? undefined : await findStart(native)
        setProfile('gps', s)
        localStorage.removeItem(manualKey)
        if (telegramGPS()) localStorage.setItem('tochka-run:source', native ? 'telegram' : 'browser')
        setViaTelegram(native)
        position(fix)
        focusOn(zoom && fix ? fix.point : undefined)
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError')) {
          setGpsIssue(true)
          localStorage.setItem(manualKey, '1')
        }
        throw e
      }
    })
  }
  function simulate(city?: Town) {
    if (!city && mode === 'demo' && !locating.current) {
      setError('')
      setGpsIssue(false)
      recenter((n) => n + 1)
      return
    }
    // When the user is still waiting for a sensor response, stop the request
    // first so it cannot change the mode after the simulation has started.
    if (locating.current) {
      pendingSimulation.current = true
      locating.current.abort()
      return
    }
    void perform(async () => {
      const s = await api<State>('state?mode=demo')
      const previous = drafts.current.demo
      const resumeDraft =
        mode === 'gps' && previous && (previous.points.length || previous.title || previous.routeId)
      const nearby = mode === 'gps' && (active || gps) ? nearestCity(marker) : town
      const start = s.active
        ? nearestCity(s.active.start)
        : (city ?? (resumeDraft && previous ? previous.town : nearby))
      setProfile('demo', s, start)
      localStorage.setItem(manualKey, '1')
      localStorage.setItem(cityKey, start.name + '|' + start.region)
      if (mode === 'demo' && start !== town) {
        selectRoute('')
        setPoints([])
        setTitle('')
      }
      setTown(start)
      recenter((n) => n + 1)
      position(undefined)
      focusOn(undefined)
      setGpsIssue(false)
      show(null)
    })
  }
  async function load(next: Mode) {
    let auto = false
    await perform(async () => {
      const s = await api<State>('state?mode=' + next)
      setProfile(next, s)
      if (staticDemo && !localStorage.getItem(welcomeKey)) show('welcome')
      else if (page === 'run' && !s.active && !localStorage.getItem(manualKey)) {
        auto = next === 'gps'
        if (!auto && !staticDemo && navigator.permissions) {
          try {
            auto = (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'
          } catch {
            /* no permission API */
          }
        }
      }
    })
    if (auto) await detect(viaTelegram, false)
  }
  useEffect(() => {
    void load(mode)
  }, [])
  useEffect(() => {
    if (page === 'run' && state && missingGPS && !localStorage.getItem(manualKey)) {
      void detect(viaTelegram, false)
    }
  }, [page])
  async function action(input: object) {
    const s = await api<State>('action?mode=' + mode, input)
    setState(s)
    if (active && !s.active && mode === 'gps') {
      // Retain the last position in memory only. Recheck it before a new draw.
      const last = tr.samples.at(-1)
      const { lat, lon } = last ?? gps?.point ?? active.start
      position({
        point: { lat, lon },
        accuracy: last?.accuracy ?? gps?.accuracy ?? 0,
        received: 0,
        previewOnly: false,
      })
      focusOn(undefined)
    }
    show(null)
    return s
  }
  function startJob(id?: string) {
    void perform(async () => {
      let start = origin
      if (mode === 'gps' && (!gps || gps.previewOnly || Date.now() - gps.received > 30000)) {
        const fix = await findStart()
        position(fix)
        if (fix.previewOnly || !precise(fix.accuracy)) return
        if (gps && distance(gps.point, fix.point) > 50) {
          setError('Старт изменился. Проверь своё положение на карте и подтверди выбор.')
          return
        }
        start = fix.point
      }
      await action(id ? { type: 'custom', routeId: id, start } : { type: 'draw', level, start })
      toggle(false)
      setPoints([])
      selectRoute('')
      window.scrollTo(0, 0)
    })
  }
  function finish() {
    void perform(async () => {
      if (!active) return
      if (mode === 'gps') checkTrack(active, tr.samples, Date.now(), gpsPolicy)
      tr.freeze()
      const s = await action({
        type: 'finish',
        id: active.id,
        samples: mode === 'gps' ? tr.samples : [],
      })
      done(s.history.find((r) => r.id === active.id))
      selectHome(s.houses.find((h) => h.runId === active.id)?.id ?? '')
      show('reward')
    })
  }
  useEffect(() => {
    if (mode === 'demo' && tr.running && tr.complete && !modal && !busy) finish()
  }, [tr.complete, tr.running, mode, modal, busy])
  const add = (p: Point) => {
    setError('')
    if (!validPoint(p)) {
      setError('Выбери точку на карте.')
      return
    }
    if (waypoints.length >= 12) {
      setError('В маршруте уже 12 точек.')
      return
    }
    selectRoute('')
    setPoints([...waypoints, p])
  }
  function undoPoint() {
    selectRoute('')
    setPoints(waypoints.slice(0, -1))
    setError('')
  }
  function profile() {
    show('profile')
  }
  const startHint = search ? (
    <span role="status">{search.message}</span>
  ) : gps?.previewOnly ? (
    <span role="status">
      {accuracyText(gps.accuracy)}. Для записи нужно до {localAccuracy} м.
    </span>
  ) : mode === 'gps' && gps && !precise(gps.accuracy) ? (
    <span role="status">{accuracyText(gps.accuracy)}. Проверь метку.</span>
  ) : null
  const alternative = telegramGPS() && !search && (gpsIssue || !!startHint)
  const warning = error && (
    <div className="notice" role="alert">
      {error}
      <button aria-label="Скрыть ошибку" onClick={() => setError('')}>
        <X size={18} />
      </button>
    </div>
  )
  if (!state)
    return (
      <main className="empty">
        <h1>Точка</h1>
        {error ? (
          <>
            {warning}
            <button className="secondary" onClick={() => load(mode)}>
              Попробовать ещё раз
            </button>
          </>
        ) : (
          <p>Загружаем карту…</p>
        )}
      </main>
    )

  const reward = state.houses.find((h) => h.id === home)
  return (
    <>
      <header>
        <div className="wrap header-inner">
          <a href="#run" className="logo" aria-label="Точка">
            <img alt="" src={import.meta.env.BASE_URL + 'mark.svg'} />
            Точка
          </a>
          <nav>
            {nav.map(([id, text, Icon]) => (
              <a
                href={'#' + id}
                key={id}
                aria-current={page === id ? 'page' : undefined}
                onClick={() => {
                  setError('')
                  if (id === 'city') selectHome('')
                }}
              >
                <Icon />
                {text}
              </a>
            ))}
          </nav>
          <button className="profile" onClick={profile} aria-label="Профиль">
            <span>
              <Art kind="avatar" />
            </span>
            <strong>{state.name}</strong>
            <ChevronDown size={16} />
          </button>
        </div>
      </header>
      <main className={'wrap ' + (recording ? 'recording' : '')}>
        {!modal && warning}
        {recording && page !== 'run' && (
          <button className="secondary ongoing" onClick={() => go('run')}>
            <Clock3 size={18} />
            {time(tr.seconds)} · Вернуться к пробежке
          </button>
        )}
        {page !== 'run' && (
          <div className="row page-title">
            <h1>{nav.find((n) => n[0] === page)?.[1]}</h1>
          </div>
        )}
        {page === 'run' ? (
          <div className="dashboard">
            {missingGPS ? (
              <section className="map-panel panel waiting-position" aria-label="Местоположение">
                <button className="secondary" disabled={busy && !search} onClick={() => detect()}>
                  {search ? <LoaderCircle className="spin" /> : <LocateFixed />}
                  {search ? 'Отменить поиск' : 'Где я'}
                </button>
              </section>
            ) : (
              <RunMap
                {...{ level, origin, active, add }}
                town={townName}
                locating={!!search}
                disabled={busy}
                focus={focus}
                simulation={mode === 'demo'}
                centerRequest={centerRequest}
                locate={() => detect()}
                accuracy={active ? undefined : gps?.accuracy}
                points={waypoints}
                plan={active?.plan ?? preview?.plan}
                selected={!!selectedRoute}
                undo={undoPoint}
                routeError={preview?.error}
                simulated={mode === 'demo' && recording ? tr.meters : undefined}
                custom={custom && !active}
                samples={tr.samples}
                location={() => {
                  setError('')
                  show('city')
                }}
              />
            )}
            <section className="panel control">
              {!recording && (
                <div className="row mode-heading">
                  <h1 className="sr-only">{active ? 'Точка выбрана' : 'Новая пробежка'}</h1>
                  <div className="run-modes" role="group" aria-label="Режим пробежки">
                    <button
                      aria-pressed={mode === 'gps'}
                      disabled={busy}
                      onClick={() => {
                        if (mode !== 'gps') void detect(viaTelegram, false)
                        else if (!missingGPS) recenter((n) => n + 1)
                      }}
                    >
                      <Navigation size={18} />С GPS
                    </button>
                    <button
                      aria-pressed={mode === 'demo'}
                      disabled={busy && !search}
                      onClick={() => simulate()}
                    >
                      <Play size={17} />
                      Симуляция
                    </button>
                  </div>
                  <button aria-label="Как это работает" className="plain" onClick={() => show('help')}>
                    <CircleHelp size={21} />
                  </button>
                </div>
              )}
              {active ? (
                <Trip
                  {...{ active, mode, tr, busy, show, finish, settings }}
                  clearError={() => setError('')}
                />
              ) : (
                <>
                  <div className="seg run-kind">
                    <button onClick={() => toggle(false)} aria-pressed={!custom}>
                      <Dices />
                      Случайная
                    </button>
                    <button
                      onClick={() => {
                        toggle(true)
                        if (missingGPS && !busy) void detect(viaTelegram, false)
                      }}
                      aria-pressed={custom}
                    >
                      <RouteIcon />
                      Свой маршрут
                    </button>
                  </div>
                  {(startHint || alternative) && (
                    <div className="start-hint">
                      {startHint}
                      {alternative && (
                        <button onClick={() => detect(!viaTelegram)} disabled={busy}>
                          {viaTelegram ? 'GPS браузера' : 'GPS Telegram'}
                        </button>
                      )}
                      {gpsIssue && telegramGPS() && !busy && (
                        <button onClick={openLocationSettings}>Разрешения</button>
                      )}
                    </div>
                  )}
                  {!custom ? (
                    <>
                      <div className="difficulty">
                        <h3>Радиус поиска</h3>
                        <span className="home-prize">
                          <Art kind="home" index={0} />+{scoreChange({ level, status: 'done' })} очков
                        </span>
                      </div>
                      <div className="choices" role="radiogroup" aria-label="Радиус задания">
                        {levels.map((text, i) => (
                          <button
                            key={text}
                            role="radio"
                            onClick={() => pick(i)}
                            aria-checked={level === i}
                            tabIndex={level === i ? 0 : -1}
                            onKeyDown={(e) => {
                              const delta = ['ArrowRight', 'ArrowDown'].includes(e.key)
                                ? 1
                                : ['ArrowLeft', 'ArrowUp'].includes(e.key)
                                  ? -1
                                  : 0
                              if (delta) {
                                e.preventDefault()
                                const n = (i + delta + levels.length) % levels.length
                                pick(n)
                                e.currentTarget.parentElement?.querySelectorAll('button')[n].focus()
                              }
                            }}
                          >
                            <Art index={i} />
                            <b>{text}</b>
                            <span>
                              {i < 3
                                ? 'до ' + km(limits[i]) + ' км'
                                : inArea(origin)
                                  ? 'Без лимита'
                                  : 'до 16 км'}
                            </span>
                            <i />
                          </button>
                        ))}
                      </div>
                      <button
                        className="primary"
                        disabled={busy || needsStart}
                        onClick={() => startJob()}
                      >
                        <Dices />
                        {busy && !search ? 'Ищем точку…' : 'Получить точку'}
                      </button>
                    </>
                  ) : (
                    <div className="custom">
                      {state.routes.length > 0 && (
                        <div className="saved">
                          {state.routes.map((r) => (
                            <div key={r.id}>
                              <button
                                className={r.id === routeId ? 'chosen' : ''}
                                onClick={() => {
                                  selectRoute(r.id)
                                  setPoints([])
                                }}
                              >
                                <MapPinned size={18} />
                                {r.name}
                              </button>
                              <button
                                aria-label={'Удалить ' + r.name}
                                onClick={() => {
                                  selectRoute(r.id)
                                  show('deleteRoute')
                                }}
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="row">
                        <b>
                          {waypoints.length
                            ? 'Точек на карте · ' + waypoints.length
                            : 'Выбери финиш на карте'}
                        </b>
                        <button
                          className="plain"
                          disabled={!points.length && !routeId}
                          onClick={undoPoint}
                          aria-label="Убрать последнюю точку"
                        >
                          <Undo2 size={18} />
                        </button>
                      </div>
                      {waypoints.length > 0 && !needsStart && (
                        <div aria-live="polite">
                          {preview?.plan ? (
                            <Energy meters={preview.plan.meters} settings={settings} label="По улицам" />
                          ) : (
                            <p>{preview?.error || 'Строим маршрут…'}</p>
                          )}
                        </div>
                      )}
                      {selectedRoute ? (
                        <button
                          disabled={busy || needsStart || !!preview?.error}
                          className="primary"
                          onClick={() => startJob(selectedRoute.id)}
                        >
                          Выбрать маршрут
                        </button>
                      ) : (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            perform(async () => {
                              const s = await action({
                                type: 'save',
                                start: origin,
                                name: title,
                                points: preview?.plan?.stops ?? points,
                              })
                              setPoints([])
                              setTitle('')
                              selectRoute(s.routes[0].id)
                            })
                          }}
                        >
                          <input
                            aria-label="Название маршрута"
                            required
                            maxLength={50}
                            placeholder="Название маршрута"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                          />
                          <button
                            className="primary"
                            disabled={
                              busy || needsStart || !points.length || !title.trim() || !preview?.plan
                            }
                          >
                            <Plus />
                            Сохранить маршрут
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
            {!recording && (
              <>
                <Banner
                  homes={state.houses}
                  open={() => {
                    selectHome('')
                    go('city')
                  }}
                />
                <Stats list={state.history} open={() => go('history')} />
              </>
            )}
          </div>
        ) : page === 'city' ? (
          <City
            key={home}
            state={state}
            select={home}
            busy={busy}
            place={(id, slot) =>
              perform(async () => {
                await action({ type: 'place', id, slot })
              })
            }
          />
        ) : page === 'ranking' ? (
          <Ranking state={state} mode={mode} profile={profile} />
        ) : (
          <HistoryPage state={state} />
        )}
      </main>
      {modal && (
        <Dialog
          title={modal === 'stop' && mode === 'demo' ? 'Остановить симуляцию?' : titles[modal]}
          close={close}
        >
          {warning}
          {modal === 'welcome' && (
            <Welcome
              close={close}
              start={() => {
                localStorage.setItem(welcomeKey, '1')
                show(null)
                void detect(viaTelegram, false)
              }}
            />
          )}
          {modal === 'city' && (
            <CityPicker current={mode === 'demo' ? town : undefined} select={simulate} busy={busy} />
          )}
          {modal === 'profile' && (
            <Profile
              {...{ state, mode, busy }}
              save={(name, visible) =>
                perform(async () => {
                  await action({ type: 'profile', name, visible })
                })
              }
              remove={() => show('remove')}
            />
          )}
          {modal === 'remove' && (
            <>
              <p>
                {staticDemo
                  ? 'Псевдоним, маршруты, история и дома в обоих режимах исчезнут с этого устройства. Восстановить их не получится.'
                  : 'Все забеги, маршруты, результаты и дома в обоих режимах будут удалены без возможности восстановления.'}
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await api('delete', {})
                    localStorage.removeItem(modeKey)
                    localStorage.removeItem(cityKey)
                    localStorage.setItem(manualKey, '1')
                    localStorage.removeItem('tochka-run:source')
                    tr.stop()
                    location.replace(location.pathname)
                  })
                }
              >
                Удалить данные
              </button>
              <button className="textbtn" onClick={close}>
                Отмена
              </button>
            </>
          )}
          {modal === 'help' && (
            <>
              <p>До цели от 500 м по прямой. Путь по улицам может быть длиннее.</p>
              <p>
                {mode === 'demo'
                  ? 'Симуляция начинается в центре города и длится 30 секунд.'
                  : 'Для старта и финиша подойди к метке на 50 м. Оставь экран включённым.'}
              </p>
              <p>
                Случайная цель приносит дом и очки. Отказ стоит 5 очков. У каждого режима свой прогресс.
              </p>
              <button className="primary" onClick={close}>
                Понятно
              </button>
            </>
          )}
          {(modal === 'decline' ||
            modal === 'cancel' ||
            modal === 'stop' ||
            modal === 'deleteRoute') && (
            <>
              <p>
                {
                  {
                    decline: 'Отказ стоит 5 очков.',
                    cancel: 'Маршрут сохранится. Очки останутся.',
                    stop:
                      mode === 'demo'
                        ? 'Точка сохранится. Можно начать заново.'
                        : 'Запись пропадёт. Точка сохранится.',
                    deleteRoute: 'Маршрут исчезнет из сохранённых. Прошлые забеги останутся в истории.',
                  }[modal]
                }
              </p>
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  perform(async () => {
                    if (modal === 'stop') {
                      tr.stop()
                      show(null)
                    } else if (modal === 'deleteRoute') {
                      await action({ type: 'remove', id: routeId })
                      selectRoute('')
                    } else await action({ type: 'decline', id: active?.id })
                  })
                }
              >
                {
                  {
                    decline: 'Подтвердить отказ',
                    cancel: 'Отменить маршрут',
                    stop: mode === 'demo' ? 'Остановить симуляцию' : 'Остановить запись',
                    deleteRoute: 'Удалить маршрут',
                  }[modal]
                }
              </button>
              <button className="textbtn" onClick={close}>
                Вернуться
              </button>
            </>
          )}
          {modal === 'reward' && finished && (
            <div className="reward">
              {reward ? (
                <>
                  <Art kind="home" index={reward.kind} />
                  <h2>{houseNames[reward.kind]}</h2>
                  <span className="reward-points">
                    {rarity(reward.kind)} · +{scoreChange(finished)} очков
                  </span>
                </>
              ) : (
                <Flag />
              )}
              <p>{finished.name}</p>
              <div className="numbers">
                <span>
                  <b>{len(finished.meters)}</b>Пройдено
                </span>
                <span>
                  <b>{time(finished.seconds)}</b>
                  {mode === 'demo' ? 'Расчётное время' : 'Время'}
                </span>
              </div>
              <Energy meters={finished.meters} settings={settings} />
              {finished.precision === 'approximate' && (
                <p>Расстояние примерное из-за погрешности GPS.</p>
              )}
              {reward && (
                <button className="primary" onClick={() => go('city')}>
                  Поставить дом
                </button>
              )}
              <button className="textbtn" onClick={() => go('run')}>
                К карте
              </button>
            </div>
          )}
        </Dialog>
      )}
    </>
  )
}

openMiniApp()
createRoot(document.getElementById('root')!).render(<App />)
