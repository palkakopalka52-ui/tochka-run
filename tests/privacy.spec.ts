import { test, expect } from '@playwright/test'

const headers = { 'X-RunQuest': '1' }
const profile = { type: 'profile', name: 'Марина', visible: true }

test('Гостевой профиль создаётся только явным запросом с сайта', async ({ request }) => {
  const attempts = [
    await request.get('/api/state'),
    await request.get('/api/missing', { headers }),
    await request.get('/api/rankings?month=2026-12', { headers }),
    await request.get('/api/state?mode=bad', { headers }),
    await request.get('/api/state', { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } }),
    await request.get('/api/state', { headers: { ...headers, Origin: 'https://example.org' } }),
    await request.post('/api/action?mode=gps', { headers, data: profile }),
    await request.post('/api/delete', { headers, data: {} }),
  ]
  for (const response of attempts) {
    expect(response.status()).toBeGreaterThanOrEqual(400)
    expect(response.headers()['set-cookie']).toBeUndefined()
  }
  expect((await request.storageState()).cookies).toHaveLength(0)
  const created = await request.get('/api/state?mode=demo', { headers })
  expect(created.status()).toBe(200)
  expect(created.headers()['cache-control']).toBe('no-store')
  expect(created.headers()['set-cookie']).toContain('Max-Age=7776000')
  expect((await request.storageState()).cookies).toContainEqual(
    expect.objectContaining({ name: 'rq', httpOnly: true, sameSite: 'Strict' }),
  )
  expect((await created.json()).houses).toHaveLength(3)
})

test('Демо не меняет согласие, удалённая сессия теряет доступ к обоим режимам', async ({ request }) => {
  const create = await request.get('/api/state?mode=gps', { headers })
  expect((await create.json()).visible).toBe(false)
  const prior = (await request.storageState()).cookies.find((c) => c.name === 'rq')!
  const post = (mode: string) => request.post('/api/action?mode=' + mode, { headers, data: profile })
  expect((await post('demo')).status()).toBe(403)
  expect((await (await request.get('/api/state?mode=gps', { headers })).json()).visible).toBe(false)
  expect((await post('gps')).status()).toBe(200)
  expect((await request.post('/api/delete', { data: {} })).status()).toBe(403)
  expect(
    (
      await request.post('/api/delete', {
        headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' },
        data: {},
      })
    ).status(),
  ).toBe(403)
  expect((await request.post('/api/delete', { headers, data: { owner: 'other' } })).status()).toBe(400)
  expect((await request.post('/api/delete', { headers, data: [] })).status()).toBe(400)
  expect(
    (
      await request.post('/api/delete', {
        headers: { ...headers, 'Content-Type': 'application/json' },
        data: '',
      })
    ).ok(),
  ).toBe(false)
  expect((await (await request.get('/api/state?mode=gps', { headers })).json()).visible).toBe(true)
  const removed = await request.post('/api/delete', { headers, data: {} })
  expect(removed.status()).toBe(200)
  expect(await removed.json()).toEqual({ ok: true })
  expect((await request.storageState()).cookies.some((c) => c.name === 'rq')).toBe(false)
  const oldCookie = { Cookie: 'rq=' + prior.value }
  for (const mode of ['demo', 'gps']) {
    expect((await request.get('/api/state?mode=' + mode, { headers: oldCookie })).status()).toBe(403)
  }
  expect(
    (
      await request.post('/api/action?mode=gps', {
        headers: { ...headers, ...oldCookie },
        data: profile,
      })
    ).status(),
  ).toBe(403)
  const replacement = await request.get('/api/state?mode=gps', { headers })
  expect(await replacement.json()).toMatchObject({
    name: 'Бегун',
    visible: false,
    houses: [],
    history: [],
    routes: [],
    active: null,
  })
  expect((await request.storageState()).cookies.find((c) => c.name === 'rq')?.value).not.toBe(
    prior.value,
  )
})
