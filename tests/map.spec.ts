import { test, expect } from '@playwright/test'
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test('Два пальца меняют масштаб улиц. Размер бегуна и масштаб страницы постоянны', async ({
  page,
  context,
}) => {
  await page.goto('/')
  const canvas = page.locator('canvas.cartography')
  await expect(canvas).toBeVisible()
  const runner = page.locator('.player .runner')
  const circle = page.locator('.map .leaflet-overlay-pane path').first()
  await expect(runner).toBeVisible()
  const before = await runner.boundingBox()
  const bounds = await page.locator('.map').boundingBox()
  const width = (await circle.boundingBox())!.width
  const client = await context.newCDPSession(page)
  const pinch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', delta: number) => {
    await client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd'
          ? []
          : [-1, 1].map((sign, id) => ({
              id,
              x: bounds!.x + bounds!.width / 2 + sign * delta,
              y: bounds!.y + bounds!.height / 2 - 9,
            })),
    })
  }
  await pinch('touchStart', 26)
  for (const distance of [38, 50, 62, 72]) {
    await pinch('touchMove', distance)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
    expect((await runner.boundingBox())!.width).toBe(before!.width)
    expect(await page.evaluate(() => visualViewport?.scale)).toBe(1)
  }
  await pinch('touchEnd', 0)
  await expect.poll(async () => (await circle.boundingBox())!.width).toBeGreaterThan(width * 1.6)
  expect((await runner.boundingBox())!.height).toBe(before!.height)
})
test('Город открывает поиск, прицел обновляет и приближает положение', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ростов-на-Дону' }).click()
  await page.getByRole('button', { name: 'Показать ещё' }).click()
  await expect(page.locator('.town-list button[aria-pressed]')).toHaveCount(120)
  await page.getByLabel('Поиск города').fill('новосибирск')
  await expect(page.locator('.town-list button').first()).toContainText('Новосибирск')
  await page.getByRole('button', { name: 'Закрыть' }).click()
  const ring = page.locator('.map .leaflet-overlay-pane path').first()
  const diameter = (await ring.boundingBox())!.width
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 47.227394, longitude: 39.749168, accuracy: 4 })
  await page.getByRole('button', { name: 'С GPS' }).click()
  await expect(page.getByRole('button', { name: 'С GPS' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Где я' }).click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rq-mode'))).toBe('gps')
  await expect.poll(async () => (await ring.boundingBox())!.width).toBeGreaterThan(diameter * 2)
  await expect(page.getByRole('button', { name: 'Уточнить старт' })).toHaveCount(0)
})

test('Симуляция возвращает в центр города, сохраняет GPS-задание и финиширует сама', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 47.227394, longitude: 39.749168, accuracy: 4 })
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const mode = (name: string) => expect(button(name)).toHaveAttribute('aria-pressed', 'true')
  await mode('С GPS')
  const draw = async (target: string) => {
    const data = page.waitForResponse('**/api/action?mode=' + target)
    await button('Получить точку').click()
    const active = (await (await data).json()).active
    expect(active.radius).toBeLessThanOrEqual(1000)
    return active
  }
  const real = await draw('gps')
  expect(real.start).toEqual({ lat: 47.227394, lon: 39.749168 })
  await button('Симуляция').click()
  await mode('Симуляция')
  const simulation = await draw('demo')
  expect(simulation.start).toEqual({ lat: 47.222, lon: 39.715 })
  await button('С GPS').click()
  await expect(page.locator('.destination b')).toHaveText(real.name)
  await button('Симуляция').click()
  await page.reload()
  await mode('Симуляция')
  await expect(page.locator('.destination b')).toHaveText(simulation.name)
  await page.clock.install()
  await button('Начать симуляцию').click()
  await expect(button('С GPS')).toHaveCount(0)
  await page.getByRole('link', { name: 'История', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'История' })).toBeVisible()
  await page.clock.fastForward(30_100)
  await expect(page.getByRole('dialog')).toContainText('Финиш!')
  await button('К карте').click()
  await expect(page.locator('.map')).toBeVisible()
  await button('С GPS').click()
  await expect(page.locator('.destination b')).toHaveText(real.name)
  const get = async (m: string) =>
    (await page.request.get('/api/state?mode=' + m, { headers: { 'X-RunQuest': '1' } })).json()
  const gps = await get('gps'),
    demo = await get('demo')
  expect(gps.history).toHaveLength(0)
  expect(gps.active.id).toBe(real.id)
  expect(demo.houses).toHaveLength(1)
  expect(demo.history.map((run: { id: string }) => run.id)).toEqual([simulation.id])
})

test('Прицел симуляции не меняет город и не сбрасывает черновик', async ({ page, context }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await button('Свой маршрут').click()
  await page.locator('.map').click({ position: { x: 105, y: 142 } })
  await page.getByLabel('Название маршрута').fill('До сквера')
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 47.227394, longitude: 39.749168, accuracy: 4 })
  await button('В центр города').click()
  await expect(button('Симуляция')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Название маршрута')).toHaveValue('До сквера')
  await button('С GPS').click()
  await expect(button('С GPS')).toHaveAttribute('aria-pressed', 'true')
  await button('Симуляция').click()
  await expect(page.getByLabel('Название маршрута')).toHaveValue('До сквера')
  await expect(page.locator('.custom .row')).toContainText('Точек на карте · 1')
})

test('Москва остаётся в симуляции даже если датчик сообщает Ростов', async ({ page, context }) => {
  await page.route('https://tile.openstreetmap.org/**', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
    }),
  )
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 55.75124, longitude: 37.618423, accuracy: 5 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await expect(page.locator('.map-town')).toHaveText('Москва')
  await button('Симуляция').click()
  await expect(button('В центр города')).toBeVisible()
  await context.setGeolocation({ latitude: 47.227394, longitude: 39.749168, accuracy: 4 })
  await button('В центр города').click()
  await page.reload()
  await expect(button('Симуляция')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.map-town')).toHaveText('Москва')
  await button('С GPS').click()
  await expect(page.locator('.map-town')).toHaveText('Ростов-на-Дону')
})

test('Отмена поиска возвращает симуляцию. Поздний ответ датчика не меняет режим', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rq-mode', 'gps')
    const sensor = window as Window & { respond?: () => void }
    navigator.geolocation.watchPosition = (ok) => {
      sensor.respond = () =>
        ok({
          coords: { latitude: 55.75124, longitude: 37.618423, accuracy: 4 },
          timestamp: Date.now(),
        } as GeolocationPosition)
      return 123
    }
    navigator.geolocation.clearWatch = () => {}
  })
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Отменить поиск')).toBeVisible()
  await expect(page.locator('.map-town')).toHaveCount(0)
  await button('Симуляция').click()
  await expect(button('В центр города')).toBeVisible()
  await page.evaluate(() => (window as Window & { respond?: () => void }).respond!())
  await expect(button('Симуляция')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.map-town')).toHaveText('Ростов-на-Дону')
  await expect(button('Получить точку')).toBeEnabled()
})
