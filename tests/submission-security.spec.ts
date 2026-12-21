import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { center } from '../shared.ts'
import type { State } from '../shared.ts'

// Only the local Playwright server with DATABASE=:memory: and freshly created guest contexts.
test.use({ trace: 'off' })
test.beforeEach(({ baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:4174')
})

const headers = { 'X-RunQuest': '1' }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function state(page: Page): Promise<State> {
  const res = await page.request.get('/api/state?mode=demo', { headers })
  expect(res.status()).toBe(200)
  return res.json()
}

async function saveRoute(page: Page, name: string) {
  await button(page, 'Свой маршрут').click()
  await page.locator('.map').click({ position: { x: 190, y: 184 } })
  await page.getByLabel('Название маршрута').fill(name)
  await button(page, 'Сохранить маршрут').click()
  await expect(button(page, name)).toBeVisible()
}

test('Название маршрута <script> остаётся буквальным текстом после сохранения и перезагрузки', async ({
  page,
}) => {
  const literal = '<script>'
  await page.goto('/')
  await saveRoute(page, literal)
  expect((await state(page)).routes[0].name).toBe(literal)
  await page.reload()
  await button(page, 'Свой маршрут').click()
  await expect(button(page, literal)).toHaveText(literal)
  await expect(page.locator('#root script')).toHaveCount(0)
  await button(page, literal).click()
  await button(page, 'Выбрать маршрут').click()
  await expect(page.locator('.destination b')).toHaveText(literal)
  await expect(page.locator('#root script')).toHaveCount(0)
  await button(page, 'Начать симуляцию').click()
  await button(page, 'Сразу к финишу').click()
  await button(page, 'К карте').click()
  await page.getByRole('link', { name: 'История' }).click()
  await expect(page.getByText(literal, { exact: true })).toBeVisible()
  await expect(page.locator('#root script')).toHaveCount(0)
})

test('У тестовых гостей A и B раздельные профили, маршруты, задания и дома', async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL })
  try {
    for (const [guest, name] of [
      [a, 'Тест А'],
      [b, 'Тест Б'],
    ] as const) {
      await state(guest)
      const res = await guest.request.post('/api/action?mode=gps', {
        headers,
        data: { type: 'profile', name, visible: false },
      })
      expect(res.status()).toBe(200)
      await guest.goto('/')
      await expect(guest.getByRole('button', { name: 'Профиль' })).toContainText(name)
    }
    await button(a, 'Получить точку').click()
    await button(a, 'Начать симуляцию').click()
    await button(a, 'Сразу к финишу').click()
    await button(a, 'К карте').click()
    const routeName = 'Личный маршрут А'
    await saveRoute(a, routeName)
    await button(a, 'Выбрать маршрут').click()
    await expect(a.locator('.destination b')).toHaveText(routeName)
    const first = await state(a)
    expect(first.name).toBe('Тест А')
    expect(first.active?.name).toBe(routeName)
    const second = await state(b)
    expect(second).toMatchObject({ name: 'Тест Б', visible: false, routes: [], active: null })
    expect(JSON.stringify(second)).not.toContain('Тест А')
    expect(JSON.stringify(second)).not.toContain(routeName)
    await b.reload()
    await button(b, 'Свой маршрут').click()
    await expect(b.getByLabel('Название маршрута')).toBeVisible()
    await expect(button(b, routeName)).toHaveCount(0)

    // IDs are taken solely from the guest created above. No auth material is read or copied.
    const routeId = first.routes[0].id
    const id = first.active!.id
    for (const data of [
      { type: 'custom', routeId, start: center },
      { type: 'remove', id: routeId },
      { type: 'decline', id },
      { type: 'finish', id, samples: [] },
      { type: 'place', id: first.houses[0].id, slot: null },
    ]) {
      const denied = await b.request.post('/api/action?mode=demo', { headers, data })
      expect(denied.status(), data.type).toBe(404)
      expect(await denied.json()).toEqual({ error: 'Запись не найдена.' })
    }
    expect(await state(a)).toEqual(first)
    expect(await state(b)).toEqual(second)

    // The owner can still close the very same task and remove its saved route.
    for (const data of [
      { type: 'decline', id },
      { type: 'remove', id: routeId },
    ]) {
      const allowed = await a.request.post('/api/action?mode=demo', { headers, data })
      expect(allowed.status()).toBe(200)
    }
    expect(await state(a)).toMatchObject({ name: 'Тест А', active: null, routes: [] })
    expect(await state(b)).toEqual(second)
  } finally {
    await b.close()
  }
})
