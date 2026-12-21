// Local operator tool. Run separately from the public website.
import { randomBytes } from 'node:crypto'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import helmet from 'helmet'

const host = '127.0.0.1:4188'
const origin = 'http://' + host
type Menu =
  { type: 'default' | 'commands' } | { type: 'web_app'; text: string; web_app: { url: string } }
type Session = { token: string; username: string; previous: Menu; configured: boolean }
type View = { username: string | null; configured: boolean; kept: boolean }

function asMenu(value: unknown): Menu {
  const m = value as Menu
  if (m?.type === 'default' || m?.type === 'commands') return { type: m.type }
  if (m?.type === 'web_app' && typeof m.text === 'string' && typeof m.web_app?.url === 'string')
    return { type: 'web_app', text: m.text, web_app: { url: m.web_app.url } }
  throw new Error('Неизвестный тип меню')
}

function page(nonce: string, csrf: string, url: string, initial: View) {
  return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Точка · Тестовый бот</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;background:#f5f6f8;color:#181c24;font:16px/1.5 system-ui,sans-serif;padding:16px}
main{width:min(100%,480px);padding:clamp(20px,5vw,36px);border:1px solid #e4e6eb;background:white;border-radius:22px}
header{display:flex;align-items:center;gap:10px;font-weight:850;font-size:23px}
i{border:6px solid #ff5314;border-radius:50% 50% 50% 0;width:24px;height:24px;transform:rotate(-45deg)}
header span{margin-left:auto;font-size:13px;font-weight:550;color:#596173}
h1{font-size:26px;line-height:1.2;letter-spacing:-.7px;margin:26px 0 12px}
p{margin:8px 0 14px;color:#535d70;font-size:15px}
small{display:block;color:#656c7b;font-size:13px;margin-top:18px}
label{display:block;font-weight:650;font-size:14px;margin:22px 0 7px}
button,input,a{border-radius:11px;width:100%;padding:13px 15px;font:inherit;min-height:48px}
button,a{display:block;background:#c23904;color:white;text-align:center;border:0;font-weight:700;cursor:pointer;margin-top:12px;text-decoration:none}
[hidden]{display:none!important}input{border:1px solid #b9bfcc}
:focus-visible{outline:3px solid #376be8;outline-offset:3px}
button:disabled{opacity:.6;cursor:progress}button:hover,a:hover{filter:brightness(.91)}
#restore{color:#222937;background:#eef0f4}
code{display:block;overflow-wrap:anywhere;font-size:13px;color:#3a465e;background:#f5f6f8;padding:10px;border-radius:8px}
#status{font-weight:550;color:#182c45;margin-top:16px}#status:empty{display:none}
</style></head>
<body><main>
<header><i></i>Точка<span>Только на этом ПК</span></header>
<h1>Меню тестового бота</h1>
<p id="intro">Используй отдельного бота. Кнопка «Открыть Точку» заменит его стандартное меню для всех пользователей и откроет сайт по адресу</p>
<code>${url.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</code>
<form id="setup" autocomplete="off" method="post">
<label for="token">Токен от BotFather</label>
<input id="token" autocomplete="off" type="password" maxlength="160" spellcheck="false" required>
<button type="submit">Настроить меню бота</button>
</form>
<p id="status" role="status"></p>
<a id="link" hidden target="_blank" rel="noopener noreferrer"></a>
<section id="permanent" hidden>
<p>Хочешь сохранить кнопку в Telegram? Сервис забудет токен и прежнее меню. При остановке кнопка останется у бота.</p>
<button id="keep">Оставить меню и забыть токен</button>
</section>
<button id="restore" hidden>Вернуть прежнее меню</button>
<footer id="notice">
<small>Токен остаётся в памяти локального сервиса и передаётся только в Telegram для настройки меню. Сообщения в чаты не отправляются.</small>
<small>По умолчанию при штатной остановке сервис попробует вернуть прежнее меню. При сбое или потере сети восстановление не гарантировано.</small>
</footer>
<noscript>Для настройки нужен JavaScript.</noscript>
</main>
<script nonce="${nonce}">
const el = id => document.getElementById(id)
function view(data) {
 el('status').textContent = data.kept
   ? 'Меню оставлено в Telegram. Токен больше не хранится сервисом. Автоматического возврата прежнего меню не будет.'
   : data.message || (data.configured?'Меню настроено и проверено.':'')
 el('setup').hidden = !!data.username
 el('intro').hidden = !!data.username
 el('notice').hidden = !!data.kept
 el('restore').hidden = !data.username || data.kept
 el('permanent').hidden = !data.configured || data.kept
 el('link').hidden = !data.configured
 if(data.configured){
   el('link').href = 'https://t.me/'+data.username
   el('link').textContent = 'Открыть @'+data.username+' в Telegram'
 }
}
async function request(path,body) {
 document.querySelectorAll('button').forEach(b=>b.disabled=true)
 try{
   const r=await fetch(path,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-CSRF':'${csrf}'},body:JSON.stringify(body)})
   const data=await r.json()
   view(data)
 }catch{
   el('status').textContent='Локальный сервис не ответил. Обнови страницу, чтобы проверить состояние.'
 }finally{document.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
el('setup').onsubmit=e=>{
 e.preventDefault()
 const token=el('token').value.trim()
 el('token').value=''
 el('status').textContent='Проверяем бота и настраиваем меню…'
 request('/setup',{token})
}
el('restore').onclick=()=>request('/restore',{})
el('keep').onclick=()=>request('/keep',{})
view(${JSON.stringify(initial)})
</script></body></html>`
}

export function createSetup(webappUrl: string, send: typeof fetch = fetch) {
  const url = new URL(webappUrl)
  if (url.protocol !== 'https:' || url.username || url.password || !/^https:\/\//i.test(webappUrl))
    throw new Error('Нужен HTTPS-адрес TELEGRAM_WEBAPP_URL без учётных данных.')
  const target: Menu = { type: 'web_app', text: 'Открыть Точку', web_app: { url: url.href } }
  const same = (a: Menu, b: Menu) => JSON.stringify(a) === JSON.stringify(b)
  const csrf = randomBytes(32).toString('hex')
  let session: Session | null = null,
    keptUsername: string | null = null,
    stopping = false,
    pending: Promise<string> | null = null
  const status = () => ({
    username: keptUsername ?? session?.username ?? null,
    configured: keptUsername !== null || !!session?.configured,
  })
  const view = (): View => ({ ...status(), kept: keptUsername !== null })
  async function api(
    token: string,
    method: 'getMe' | 'getChatMenuButton' | 'setChatMenuButton',
    menu?: Menu,
  ) {
    const response = await send('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(menu ? { menu_button: menu } : {}),
    })
    if (!response.ok) throw new Error('Telegram отклонил запрос')
    const body = (await response.json()) as { ok: boolean; result: unknown }
    if (body.ok !== true) throw new Error('Ошибка Telegram')
    return body.result
  }
  const get = async (token: string) => asMenu(await api(token, 'getChatMenuButton'))
  async function set(token: string, menu: Menu) {
    if ((await api(token, 'setChatMenuButton', menu)) !== true) throw new Error('Меню не подтверждено')
    // A successful write can precede a fresh read. Never write again on a stale read.
    for (const wait of [0, 500, 1500]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
      if (same(await get(token), menu)) return
    }
    throw new Error('Настройка меню не подтверждена')
  }
  async function setup(token: string) {
    const me = (await api(token, 'getMe')) as { username: string; is_bot: boolean }
    if (
      me?.is_bot !== true ||
      typeof me.username !== 'string' ||
      !/^[A-Za-z0-9_]{5,32}$/.test(me.username)
    )
      throw new Error('Ожидался бот Telegram')
    const previous = await get(token)
    if (same(previous, target)) {
      keptUsername = me.username
      return 'Кнопка уже была настроена.'
    }
    // Keep the original menu even if Telegram applied the update but its response was lost.
    session = { token, username: me.username, previous, configured: false }
    await set(token, target)
    session.configured = true
    return 'Меню настроено и проверено. В чате нажми «Открыть Точку».'
  }
  async function restore() {
    if (!session) return 'Нет сохранённого меню.'
    const { token, previous } = session
    const current = await get(token)
    const ours = same(current, target)
    if (ours) await set(token, previous)
    session = null
    return ours ? 'Прежнее меню восстановлено.' : 'Меню уже изменено. Оставили его как есть.'
  }

  const app = express()
  app.disable('etag')
  app.enable('strict routing')
  app.enable('case sensitive routing')
  app.use(helmet({ strictTransportSecurity: false, contentSecurityPolicy: false }))
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const forbidden = () =>
      res.status(403).json({ message: 'Запрос отклонён. Открой локальную страницу заново.' })
    if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== origin))
      return forbidden()
    if (req.method === 'GET') return next()
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.get('X-CSRF') !== csrf ||
      (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')
    )
      return forbidden()
    if (!req.is('application/json')) return res.status(415).json({ message: 'Ожидался JSON.' })
    next()
  })
  app.get('/', (_, res) => {
    const nonce = randomBytes(18).toString('base64')
    res.set(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    )
    res.type('html').send(page(nonce, csrf, url.href, view()))
  })
  app.get('/status', (_, res) => res.json(status()))
  app.post(
    ['/setup', '/restore', '/keep'],
    express.json({ limit: 512, inflate: false }),
    async (req, res) => {
      const installing = req.path === '/setup'
      if (keptUsername) return res.status(409).json(view())
      if (stopping || pending || (installing && session))
        return res
          .status(409)
          .json({ ...view(), message: 'Дождись завершения операции или верни прежнее меню.' })
      if (req.path === '/keep') {
        if (!session?.configured)
          return res
            .status(409)
            .json({ ...view(), message: 'Сначала нужно подтвердить настройку меню.' })
        keptUsername = session.username
        session = null
        return res.json(view())
      }
      const token = req.body?.token
      if (installing && (typeof token !== 'string' || !/^\d{5,20}:[A-Za-z0-9_-]{20,128}$/.test(token)))
        return res.status(400).json({ ...view(), message: 'Проверь формат токена от BotFather.' })
      try {
        pending = installing ? setup(token) : restore()
        const message = await pending
        res.json({ ...view(), message })
      } catch {
        if (session) session.configured = false
        res.status(502).json({
          ...view(),
          message: session
            ? 'Telegram не подтвердил новое меню. Проверь кнопку в боте или открой /setmenubutton в BotFather. Здесь можно вернуть прежнее меню.'
            : 'Не удалось проверить бота. Проверь токен и подключение к Telegram.',
        })
      } finally {
        pending = null
      }
    },
  )
  app.use((_, res) => res.sendStatus(404))
  const fail: ErrorRequestHandler = (_, req, res, next) => {
    res.status(400).json({ message: 'Запрос отклонён.' })
  }
  app.use(fail)
  return {
    app,
    async shutdown() {
      stopping = true
      await pending?.catch(() => {})
      await restore()
    },
  }
}

if (import.meta.main) {
  const service = createSetup(process.env.TELEGRAM_WEBAPP_URL ?? '')
  const server = service.app.listen(4188, '127.0.0.1')
  server.requestTimeout = 10000
  server.headersTimeout = 7000
  let exiting = false
  async function exit() {
    if (exiting) return
    exiting = true
    server.close()
    try {
      await service.shutdown()
    } catch {
      console.error('Не удалось подтвердить восстановление меню. Проверь его в BotFather.')
      process.exitCode = 1
    } finally {
      server.closeAllConnections()
    }
  }
  process.on('SIGTERM', exit)
  process.on('SIGINT', exit)
}
