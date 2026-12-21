import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { createSetup } from '../scripts/telegram-setup.ts'

const url = 'https://test.invalid/running'
const fake = '123456:' + 'x'.repeat(35)
const host = '127.0.0.1:4188'
const origin = 'http://' + host
const target = { type: 'web_app', text: 'Открыть Точку', web_app: { url } }

async function local() {
  const initial = { type: 'commands' }
  const telegram = { menu: initial, calls: [] as string[], timeoutOnce: false, staleOnce: false }
  const service = createSetup(url, async (input, init) => {
    assert.equal(init?.redirect, 'error')
    assert.ok(init?.signal)
    assert.equal(init.method, 'POST')
    const path = String(input)
    assert.ok(path.startsWith('https://api.telegram.org/bot' + fake + '/'))
    const action = path.split('/').pop()!
    telegram.calls.push(action)
    const body = JSON.parse(String(init.body))
    assert.ok(!('chat_id' in body))
    if (action === 'getMe')
      return Response.json({ ok: true, result: { is_bot: true, username: 'ExampleFakeBot' } })
    if (action === 'getChatMenuButton') {
      if (telegram.staleOnce && telegram.menu !== initial) {
        telegram.staleOnce = false
        return Response.json({ ok: true, result: initial })
      }
      return Response.json({ ok: true, result: telegram.menu })
    }
    assert.equal(action, 'setChatMenuButton')
    telegram.menu = body.menu_button
    if (telegram.timeoutOnce) {
      telegram.timeoutOnce = false
      throw new Error('Fake failure with sensitive path ' + path)
    }
    return Response.json({ ok: true, result: true })
  })
  const server = service.app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = (server.address() as AddressInfo).port
  let csrf = ''
  async function send(path: string, body?: object, headers: Record<string, string> = {}) {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method: body ? 'POST' : 'GET',
      headers: { host, origin, 'X-CSRF': csrf, 'Content-Type': 'application/json', ...headers },
    })
    const response = once(req, 'response')
    req.end(body ? JSON.stringify(body) : undefined)
    const [res] = await response
    let content = ''
    for await (const part of res) content += part
    assert.ok(!content.includes(fake))
    assert.equal(res.headers['cache-control'], 'no-store')
    return { code: res.statusCode, text: content }
  }
  const doc = await send('/')
  csrf = doc.text.match(/'X-CSRF':'([a-f0-9]+)'/)?.[1] ?? ''
  return { telegram, send, doc, csrf, initial, shutdown: service.shutdown, close: () => server.close() }
}

test('Локальная форма использует HTTPS и проверяет источник и формат до обращения к Telegram', async (t) => {
  assert.throws(() => createSetup('http://test.invalid/'))
  assert.throws(() => createSetup('https://name:pass@test.invalid/'))
  const { telegram, send, doc, csrf, close } = await local()
  t.after(close)
  assert.equal(doc.code, 200)
  assert.match(doc.text, /autocomplete="off" type="password"/)
  assert.equal(csrf.length, 64)
  for (const key of ['host', 'origin', 'X-CSRF', 'Sec-Fetch-Site']) {
    assert.equal((await send('/setup', { token: fake }, { [key]: 'invalid' })).code, 403)
  }
  assert.equal((await send('/setup', { token: fake }, { 'Content-Type': 'text/plain' })).code, 415)
  assert.equal((await send('/setup', { token: 'bad' })).code, 400)
  assert.deepEqual(telegram.calls, [])
})

test('Установка, проверка и восстановление меню с локальным двойником Telegram', async (t) => {
  const { telegram, send, initial, shutdown, close } = await local()
  t.after(close)
  assert.equal((await send('/setup', { token: fake })).code, 200)
  assert.deepEqual(telegram.calls, [
    'getMe',
    'getChatMenuButton',
    'setChatMenuButton',
    'getChatMenuButton',
  ])
  assert.deepEqual(telegram.menu, target)
  assert.deepEqual(JSON.parse((await send('/status')).text), {
    username: 'ExampleFakeBot',
    configured: true,
  })
  assert.equal((await send('/setup', { token: fake })).code, 409)
  assert.equal((await send('/restore', {})).code, 200)
  assert.deepEqual(telegram.menu, initial)
  assert.deepEqual(JSON.parse((await send('/status')).text), { username: null, configured: false })
  await send('/setup', { token: fake })
  await shutdown()
  assert.deepEqual(telegram.menu, initial)
})

test('При остановке сервиса изменения владельца сохраняются', async (t) => {
  const { telegram, send, shutdown, close } = await local()
  t.after(close)
  await send('/setup', { token: fake })
  telegram.menu = { type: 'default' }
  await shutdown()
  assert.deepEqual(telegram.menu, { type: 'default' })
  assert.equal(telegram.calls.at(-1), 'getChatMenuButton')
})
test('Если ответ потерялся, прежнее меню можно вернуть без повторного ввода токена', async (t) => {
  const { telegram, send, initial, close } = await local()
  t.after(close)
  telegram.timeoutOnce = true
  assert.equal((await send('/setup', { token: fake })).code, 502)
  assert.deepEqual(telegram.menu, target)
  assert.equal((await send('/restore', {})).code, 200)
  assert.deepEqual(telegram.menu, initial)
})

test('Оставить меню можно только после проверки. Токен больше не используется даже при остановке', async (t) => {
  const { telegram, send, shutdown, close } = await local()
  t.after(close)
  assert.equal((await send('/keep', {})).code, 409)
  assert.equal((await send('/setup', { token: fake })).code, 200)
  const before = telegram.calls.length
  assert.equal((await send('/keep', {}, { 'X-CSRF': 'bad' })).code, 403)
  const result = await send('/keep', {})
  assert.equal(result.code, 200)
  assert.equal(JSON.parse(result.text).kept, true)
  const expected = { username: 'ExampleFakeBot', configured: true }
  assert.deepEqual(JSON.parse((await send('/status')).text), expected)
  const reloaded = await send('/')
  assert.match(reloaded.text, /Оставить меню и забыть токен/)
  assert.match(reloaded.text, /"kept":true/)
  assert.equal((await send('/restore', {})).code, 409)
  assert.equal((await send('/setup', { token: fake })).code, 409)
  await shutdown()
  assert.deepEqual(telegram.menu, target)
  assert.equal(telegram.calls.length, before)
  assert.deepEqual(JSON.parse((await send('/status')).text), expected)
})

test('Если установка не подтверждена, забыть токен нельзя, срабатывает восстановление', async (t) => {
  const { telegram, send, initial, shutdown, close } = await local()
  t.after(close)
  telegram.timeoutOnce = true
  assert.equal((await send('/setup', { token: fake })).code, 502)
  assert.equal((await send('/keep', {})).code, 409)
  await shutdown()
  assert.deepEqual(telegram.menu, initial)
})

test('Если кнопка уже установлена, не меняем её и не сохраняем сессию', async (t) => {
  const { telegram, send, shutdown, close } = await local()
  t.after(close)
  telegram.menu = target
  const result = JSON.parse((await send('/setup', { token: fake })).text)
  assert.equal(result.kept, true)
  assert.equal(result.configured, true)
  await shutdown()
  assert.deepEqual(telegram.calls, ['getMe', 'getChatMenuButton'])
})

test('При задержке обновления Telegram проверка перечитывает меню без второй записи', async (t) => {
  const { telegram, send, close } = await local()
  t.after(close)
  telegram.staleOnce = true
  const result = await send('/setup', { token: fake })
  assert.equal(result.code, 200)
  assert.equal(JSON.parse(result.text).configured, true)
  assert.equal(telegram.calls.filter((m) => m === 'setChatMenuButton').length, 1)
  assert.equal(telegram.calls.filter((m) => m === 'getChatMenuButton').length, 3)
  await send('/keep', {})
})
