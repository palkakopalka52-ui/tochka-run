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
  await page.getByRole('button', { name: 'Где я' }).click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rq-mode'))).toBe('gps')
  await expect.poll(async () => (await ring.boundingBox())!.width).toBeGreaterThan(diameter * 2)
  await expect(page.getByRole('button', { name: 'Уточнить старт' })).toHaveCount(0)
})
