import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
const init = async (p: Page) => {
  await p.goto('/')
  await expect(p.getByText('Новая пробежка')).toBeVisible()
}
test('Точка переживает перезагрузку, отказ подтверждается, дом сохраняется', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await init(page)
  await page.getByRole('radio', { name: /Средний/ }).click()
  await expect(page.locator('.radius')).toHaveText('4 км')
  await click(page, 'Получить точку')
  const target = await page.locator('.destination b').innerText()
  await page.reload()
  await expect(page.locator('.destination b')).toHaveText(target)
  await click(page, 'Отказаться от точки')
  await click(page, 'Вернуться')
  await expect(page.locator('.destination b')).toHaveText(target)
  await click(page, 'Отказаться от точки')
  await click(page, 'Подтвердить отказ')
  await expect(page.locator('.stats .numbers span').last().locator('b')).toHaveText('1')
  await click(page, 'Профиль')
  await expect(page.locator('.profile-score b')).toHaveText('-5')
  await click(page, 'Закрыть')
  await click(page, 'Получить точку')
  await click(page, 'Начать симуляцию')
  await click(page, 'Сразу к финишу')
  await click(page, 'Поставить дом')
  await click(page, 'Свободный участок 6')
  await expect(page.locator('.plot.built')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.plot.built')).toHaveCount(1)
  await click(page, 'Свободный участок 2')
  await expect(page.locator('.plot').nth(1)).toHaveClass(/built/)
  await click(page, 'Вернуть в коллекцию')
  await expect(page.locator('.plot.built')).toHaveCount(0)
  await click(page, 'Профиль')
  await expect(page.locator('.profile-score b')).toHaveText('5')
  await click(page, 'Закрыть')
  await page.getByRole('link', { name: 'История' }).click()
  await click(page, 'Отказы')
  await expect(page.locator('.list li')).toHaveCount(1)
  await page.getByRole('link', { name: 'Рейтинг' }).click()
  await click(page, 'Предыдущий месяц')
  await click(page, 'Километры')
  await expect(page.getByText('В этом месяце пока нет результатов')).toBeVisible()
  expect(errors).toEqual([])
})
test('Свой маршрут от карты до истории', async ({ page }) => {
  await init(page)
  await click(page, 'Свой маршрут')
  const m = page.locator('.map')
  await m.click({ position: { x: 190, y: 184 } })
  await m.click({ position: { x: 308, y: 281 } })
  await click(page, 'Убрать последнюю точку')
  await page.getByLabel('Название маршрута').fill('До сквера')
  await click(page, 'Сохранить маршрут')
  await expect(page.getByText('До сквера')).toBeVisible()
  await page.reload()
  await click(page, 'Свой маршрут')
  await click(page, 'До сквера')
  await click(page, 'Выбрать маршрут')
  await click(page, 'Начать симуляцию')
  await click(page, 'Сразу к финишу')
  await expect(page.getByText('Финиш!')).toBeVisible()
  await expect(page.getByText('Поставить дом')).toHaveCount(0)
  await click(page, 'К карте')
  await page.getByRole('link', { name: 'История' }).click()
  await expect(page.getByText('До сквера')).toBeVisible()
})
test('Мобильная вёрстка, полный экран, демозабег и удаление', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await init(page)
  await click(page, 'Развернуть карту')
  await click(page, 'Приблизить')
  await click(page, 'Свернуть карту')
  await click(page, 'Получить точку')
  await click(page, 'Начать симуляцию')
  await click(page, 'Сразу к финишу')
  await click(page, 'Поставить дом')
  await click(page, 'Свободный участок 7')
  await expect(page.locator('.plot.built')).toHaveCount(1)
  for (const w of [360, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width: w, height: 820 })
    for (const name of ['Мой город', 'Рейтинг', 'История', 'Пробежка']) {
      await page.getByRole('link', { name, exact: true }).click()
      await expect(
        page.getByRole('heading', { name: name === 'Пробежка' ? 'Новая пробежка' : name, exact: true }),
      ).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w)
    }
  }
  await click(page, 'Профиль')
  await click(page, 'Удалить профиль')
  await click(page, 'Удалить данные')
  await expect(page.locator('.banner-info b')).toHaveText('0 из 24')
})
test('GPS и приватность рейтинга с настоящим API и имитацией перемещения', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 47.222, longitude: 39.715, accuracy: 5 })
  await init(page)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rq-mode'))).toBe('gps')
  await expect(page.locator('.mode-btn')).toHaveCount(0)
  await click(page, 'Профиль')
  await page.getByLabel('Псевдоним').fill('Лида')
  await page.getByLabel('Участвовать в рейтинге').check()
  await click(page, 'Сохранить')
  await click(page, 'Свой маршрут')
  await page.locator('.map').click({ position: { x: 215, y: 190 } })
  await page.getByLabel('Название маршрута').fill('Тест GPS')
  await click(page, 'Сохранить маршрут')
  await click(page, 'Выбрать маршрут')
  await click(page, 'Начать пробежку')
  await expect(page.getByText(/Держи страницу открытой/)).toBeVisible()
  await click(page, 'Финишировать')
  await expect(page.getByRole('alert')).toBeVisible()
  await click(page, 'Остановить запись')
  await page.getByRole('dialog').getByRole('button', { name: 'Остановить запись' }).click()
  await click(page, 'Отменить маршрут')
  await page.getByRole('dialog').getByRole('button', { name: 'Отменить маршрут' }).click()
  await page.getByRole('link', { name: 'Рейтинг' }).click()
  await expect(page.getByText('В этом месяце пока нет результатов')).toBeVisible()
})

test('Повтор финиша после потери ответа не выдаёт второй дом', async ({ page }) => {
  await init(page)
  await click(page, 'Получить точку')
  await click(page, 'Начать симуляцию')
  await page.route(
    '**/api/action?mode=demo',
    async (route) => {
      const server = await route.fetch()
      expect(server.ok()).toBe(true)
      await route.abort()
    },
    { times: 1 },
  )
  await click(page, 'Сразу к финишу')
  await expect(page.getByRole('alert')).toBeVisible()
  await click(page, 'Повторить отправку')
  await click(page, 'К карте')
  await expect(page.locator('.banner-info b')).toHaveText('1 из 24')
  await page.getByRole('link', { name: 'История' }).click()
  await click(page, 'Финиши')
  await expect(page.locator('.list li')).toHaveCount(1)
})

test('Управление клавиатурой, отказ GPS и возврат в демо', async ({ page, context }) => {
  await context.clearPermissions()
  await init(page)
  await page.getByRole('radio', { name: /Лёгкий/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { name: /Средний/ })).toBeChecked()
  await click(page, 'С GPS')
  await expect(page.getByRole('alert')).toBeVisible()
  await click(page, 'Ростов-на-Дону')
  await page.getByLabel('Поиск города').fill('Ростов-на-Дону')
  await page.locator('.town-list button').first().click()
  await click(page, 'Свой маршрут')
  await page.locator('.map').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('.custom .row')).toContainText('Точек на карте · 1')
})

test('На первом экране видна вся кнопка действия, включая маленькие телефоны', async ({ page }) => {
  await init(page)
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 844],
    [412, 800],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height })
    const button = await page.getByRole('button', { name: 'Получить точку' }).boundingBox()
    const nav = await page.locator('nav').boundingBox()
    expect(button!.y + button!.height, width + ' × ' + height).toBeLessThan(nav!.y)
    const town = await page.locator('.map-town').boundingBox()
    const radius = await page.locator('.radius').boundingBox()
    if (radius) expect(town!.x + town!.width).toBeLessThan(radius.x)
  }
})

test('Путь по улицам, старт и быстрый финиш видны на телефоне. Вес остаётся во вкладке', async ({
  page,
}) => {
  const log: string[] = []
  page.on('request', (r) => log.push(r.postData() ?? ''))
  await page.setViewportSize({ width: 360, height: 640 })
  await init(page)
  await click(page, 'Получить точку')
  await expect(page.locator('.walk-line')).toBeVisible()
  const before = await page.locator('.estimate b').last().innerText()
  await click(page, 'Пример для 70 кг')
  await page.getByLabel('Вес, кг').fill('83.7')
  await click(page, 'Применить вес')
  await expect(page.locator('.estimate b').last()).not.toHaveText(before)
  await page.reload()
  await expect(page.locator('.edit-weight')).toContainText('70 кг')
  const widths = [
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 844],
    [430, 932],
  ]
  for (const name of ['Начать симуляцию', 'Сразу к финишу']) {
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height })
      const action = page.getByRole('button', { name })
      await expect(action).toBeVisible()
      const rect = await action.boundingBox()
      const nav = await page.locator('nav').boundingBox()
      expect(rect!.y + rect!.height, width + 'px ' + name).toBeLessThan(nav!.y)
    }
    await click(page, name)
  }
  await expect(page.getByRole('dialog')).toContainText(before)
  expect(log.join('')).not.toMatch(/weight|ккал|\b83\.7\b/)
})

test('Редактор показывает дистанцию и отменяет точки на большой карте', async ({ page }) => {
  await init(page)
  await click(page, 'Свой маршрут')
  await click(page, 'Развернуть карту')
  // Mid-river taps must produce a recoverable error, never a straight line.
  await page.locator('.map').click({ position: { x: 702, y: 601 } })
  await expect(page.locator('.full-edit')).toContainText('Нет пути')
  await click(page, 'Убрать точку на карте')
  // Парк Горького, 47.222298, 39.709498 at zoom 14.
  await page.locator('.map').click({ position: { x: 619, y: 435 } })
  await expect(page.locator('.walk-line')).toBeVisible()
  await expect(page.locator('.full-edit')).toHaveText(/\d (км|м)/)
  await click(page, 'Убрать точку на карте')
  await expect(page.locator('.walk-line')).toHaveCount(0)
  await click(page, 'Свернуть карту')
  await expect(page.locator('.custom .row')).toContainText('Выбери финиш на карте')
})
