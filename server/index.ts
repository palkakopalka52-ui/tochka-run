import express from 'express'
import type { ErrorRequestHandler, RequestHandler } from 'express'
import helmet from 'helmet'
import { randomBytes, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { Game, retentionMs, previewRoute } from './game.ts'
import { Problem } from '../shared.ts'
const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? 4173)
const secure = process.env.HTTPS_COOKIE === '1'
mkdirSync('.local', { recursive: true, mode: 0o700 })
const game = new Game(process.env.DATABASE ?? '.local/game.sqlite')
setInterval(() => game.cleanup(), 3600000).unref()
const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' } as const
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const app = express()
app.use(
  helmet({
    strictTransportSecurity: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: dev
      ? false
      : {
          directives: {
            'upgrade-insecure-requests': null,
            'connect-src': ["'self'"],
            'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
            'frame-ancestors': ["'none'"],
          },
        },
  }),
)
app.use((_, res, next) => {
  res.set('Permissions-Policy', 'geolocation=(self), microphone=(), camera=()')
  next()
})
const limits = new Map<string, number>()
const routeLimits = new Map<string, number>()
setInterval(() => {
  limits.clear()
  routeLimits.clear()
}, 60_000).unref()
// Bound network and graph work separately, leaving finish and delete available.
let routing = 0
async function withRouteLimit<T>(ip: string = 'local', calculate: () => Promise<T>) {
  const count = (routeLimits.get(ip) ?? 0) + 1
  if (count > 60 || routing >= 4) throw new Problem('Слишком много маршрутов. Попробуй чуть позже.', 429)
  routeLimits.set(ip, count)
  routing++
  try {
    return await calculate()
  } finally {
    routing--
  }
}
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  const ip = req.ip ?? 'local'
  const count = (limits.get(ip) ?? 0) + 1
  limits.set(ip, count)
  if (count > 240) throw new Problem('Слишком много запросов. Повтори через минуту.', 429)
  const site = req.get('Sec-Fetch-Site'),
    origin = req.get('Origin')
  const expected = (secure ? 'https' : req.protocol) + '://' + req.get('Host')
  if (site === 'cross-site' || site === 'same-site' || (origin && origin !== expected))
    throw new Problem('Запрос отклонён.', 403)
  if (req.method !== 'GET' && (req.get('X-RunQuest') !== '1' || !req.is('application/json')))
    throw new Problem('Запрос отклонён.', 403)
  next()
})
// Run after parsing POST bodies. An outstanding upload cannot revive a deleted session.
const session: RequestHandler = (req, res, next) => {
  const now = Date.now()
  const mode = req.query.mode
  if (mode !== undefined && mode !== 'gps' && mode !== 'demo') throw new Problem('Выбери режим.', 400)
  game.cleanup(now)
  let token = req.get('cookie')?.match(/(?:^|; *)rq=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!token || !game.touch(hash(token), now)) {
    if (req.method !== 'GET' || req.path !== '/api/state' || req.get('X-RunQuest') !== '1')
      throw new Problem('Обнови страницу для входа.', 403)
    token = randomBytes(32).toString('hex')
    game.newPlayer(hash(token), now)
  }
  if (req.route.path !== '/api/delete')
    res.cookie('rq', token, { ...cookieOptions, maxAge: retentionMs })
  res.locals.owner = hash(token)
  res.locals.mode = mode ?? 'demo'
  next()
}
app.get('/api/state', session, (_, res) => res.json(game.state(res.locals.owner, res.locals.mode)))
app.get('/api/rankings', session, (req, res) => {
  if (typeof req.query.month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(req.query.month))
    throw new Problem('Проверь месяц.', 400)
  res.json(game.ranks(res.locals.owner, req.query.month))
})
app.post('/api/route', express.json({ limit: '4kb' }), session, async (req, res) => {
  const plan = await withRouteLimit(req.ip, () => previewRoute(req.body))
  if (!game.exists(res.locals.owner)) throw new Problem('Обнови страницу для входа.', 403)
  res.json(plan)
})
app.post('/api/action', express.json({ limit: '3mb' }), session, async (req, res) => {
  if (req.query.mode !== 'gps' && req.query.mode !== 'demo') throw new Problem('Выбери режим.', 400)
  const action = () => game.actAsync(res.locals.owner, res.locals.mode, req.body)
  const planning = req.body?.type === 'draw' || req.body?.type === 'custom'
  res.json(await (planning ? withRouteLimit(req.ip, action) : action()))
})
app.post(
  '/api/delete',
  express.text({ type: 'application/json', limit: '1kb' }),
  session,
  (req, res) => {
    // express.json() treats a zero-byte body as {}, which must not authorize deletion.
    if (typeof req.body !== 'string' || !/^\s*\{\s*\}\s*$/.test(req.body))
      throw new Problem('Для удаления нужен пустой объект.', 400)
    game.deletePlayer(res.locals.owner)
    res.clearCookie('rq', cookieOptions)
    res.json({ ok: true })
  },
)
app.use('/api', () => {
  throw new Problem('Страница не найдена.', 404)
})
const fail: ErrorRequestHandler = (e, _, res, _next) => {
  const code = e instanceof Problem ? e.status : e.status === 413 ? 413 : e.status === 400 ? 400 : 500
  res.status(code).json({
    error:
      e instanceof Problem
        ? e.message
        : code === 413
          ? 'Слишком длинная запись.'
          : 'Запрос не выполнен. Проверь данные и повтори.',
  })
}
app.use(fail)
if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      fs: {
        deny: [
          '**/.local/**',
          '**/.tools/**',
          '**/.venv/**',
          '**/.env*',
          '**/.git/**',
          '**/*.sqlite*',
          '**/*.pem',
          '**/*.crt',
        ],
      },
    },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else app.use(express.static('dist', { index: 'index.html' }))
app.listen(port, '127.0.0.1', () => console.log('Точка http://127.0.0.1:' + port))
