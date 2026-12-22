import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { distance, houseNames } from '../shared.ts'
import { chromium } from '@playwright/test'

// Exercise the static bundle in a fresh browser, with no game API running behind it.
const publicUrl = 'https://palkakopalka52-ui.github.io/tochka-run/'
const local = express().use('/tochka-run', express.static('dist-pages'))
const server = process.argv.includes('--published') ? null : local.listen(0, '127.0.0.1')
if (server) await once(server, 'listening')
const url = server ? 'http://127.0.0.1:' + server.address().port + '/tochka-run/' : publicUrl
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: [],
  })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 150))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (['data:', 'blob:'].includes(u.protocol)) return
    if (
      r.method() !== 'GET' ||
      u.origin !== new URL(url).origin ||
      !u.pathname.startsWith('/tochka-run/') ||
      r.url().includes('test_payload') ||
      u.pathname.includes('/api/')
    )
      errors.push('Unexpected request ' + u.pathname)
  })
  await page.addInitScript(() => {
    window.bridge = []
    window.fakeFix = {
      available: true,
      latitude: 47.227394,
      longitude: 39.749168,
      horizontal_accuracy: 4,
    }
    window.TelegramWebviewProxy = {
      postEvent: (name) => {
        window.bridge.push(name)
        const emit = (event, data) =>
          queueMicrotask(() => window.Telegram.WebView.receiveEvent(event, data))
        if (name === 'web_app_check_location')
          emit('location_checked', {
            available: true,
            access_requested: !!window.denied,
            access_granted: false,
          })
        if (name === 'web_app_request_location') emit('location_requested', window.fakeFix)
      },
    }
    Object.defineProperty(navigator, 'geolocation', {
      get() {
        throw Error('Unexpected browser geolocation when using the mobile Telegram bridge')
      },
    })
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = () =>
    page.waitForFunction(() => document.querySelector('canvas.cartography')?.style.width)
  await page.goto(url + '#tgWebAppVersion=8.0&tgWebAppData=test_payload')
  await ready()
  assert.deepEqual(await page.evaluate(() => window.bridge), ['web_app_ready', 'web_app_expand'])
  assert.ok(!page.url().includes('test_payload'))
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('tochka-run:local-v2')))
  const noDemo = async () => assert.doesNotMatch(await page.locator('body').innerText(), /демо/i)
  assert.match(await page.getByRole('dialog').innerText(), /демоверсия/i)
  await click('Симуляция без GPS')
  await noDemo()
  await click('Профиль')
  assert.deepEqual(await page.locator('.guest-totals b').allTextContents(), ['0', '0', '0'])
  await page.getByLabel('Псевдоним').fill('Лиса')
  await click('Сохранить')
  await page.reload()
  await ready()
  await noDemo()
  assert.equal(await page.locator('.profile strong').textContent(), 'Лиса')
  await page.getByRole('link', { name: 'Мой город' }).click()
  await page.locator('.catalog-item').first().waitFor()
  assert.equal(await page.locator('.catalog-item').count(), houseNames.length)
  await page.locator('.catalog-item').last().click()
  assert.equal(await page.locator('#catalogue-title').innerText(), houseNames.at(-1))
  await click('Следующий дом')
  assert.equal(await page.locator('#catalogue-title').innerText(), houseNames[0])
  await click('Закрыть')
  await page.getByRole('link', { name: 'Рейтинг' }).click()
  await noDemo()
  for (const screen of ['Мой город', 'История', 'Рейтинг']) {
    await page.getByRole('link', { name: screen, exact: true }).click()
    assert.doesNotMatch(await page.locator('main').innerText(), /GPS|геолокац|симуляц/i)
    assert.equal(await page.locator('.mode-btn,.locate').count(), 0)
  }
  await page.getByRole('link', { name: 'Пробежка' }).click()
  await ready()
  await click('Получить точку')
  await page.locator('.walk-line').waitFor()
  const firstGoal = await page.locator('.destination b').innerText()
  await page.reload()
  await ready()
  await click('Отказаться от точки')
  await click('Вернуться')
  assert.equal(await page.locator('.destination b').innerText(), firstGoal)
  await click('Отказаться от точки')
  await click('Подтвердить отказ')
  assert.equal(await page.locator('.stats .numbers span').last().locator('b').innerText(), '1')
  await click('Получить точку')
  await page.locator('.walk-line').waitFor()
  const name = await page.locator('.destination b').innerText()
  await page.reload()
  await ready()
  assert.equal(await page.locator('.destination b').innerText(), name)
  const planned = await page.locator('.estimate b').first().innerText()
  await click('Начать симуляцию')
  await click('Сразу к финишу')
  assert.equal(await page.locator('.reward .numbers b').first().innerText(), planned)
  await click('Поставить дом')
  await click('Свободный участок 6')
  await page.locator('.plot.built').first().waitFor()
  await page.reload()
  await page.locator('.plot.built').first().waitFor()
  await page.getByRole('link', { name: 'Пробежка' }).click()
  await ready()
  await click('Свой маршрут')
  await page.locator('.map').tap({ position: { x: 68, y: 140 } })
  await page.locator('.walk-line').waitFor()
  const literal = '<script>'
  await page.getByLabel('Название маршрута').fill(literal)
  await click('Сохранить маршрут')
  await page.reload()
  await ready()
  await click('Свой маршрут')
  await click(literal)
  assert.equal(await page.locator('#root script').count(), 0)
  await click('Выбрать маршрут')
  assert.equal(await page.locator('.destination b').innerText(), literal)
  assert.equal(await page.locator('#root script').count(), 0)
  await click('Начать симуляцию')
  await click('Сразу к финишу')
  await click('К карте')
  await page.getByRole('link', { name: 'История' }).click()
  await page.getByText(literal, { exact: true }).waitFor()
  assert.equal(await page.locator('#root script').count(), 0)
  await page.getByRole('link', { name: 'Пробежка' }).click()
  await noDemo()
  await ready()
  assert.deepEqual(await page.evaluate(() => window.bridge), ['web_app_ready', 'web_app_expand'])
  assert.equal(await page.locator('.locate').count(), 1)
  assert.equal(await page.locator('.mode-btn').count(), 0)
  await click('Ростов-на-Дону')
  await page.getByLabel('Поиск города').fill('Казань')
  assert.match(await page.locator('.town-list button').first().innerText(), /Казань/)
  assert.deepEqual(await page.evaluate(() => window.bridge), ['web_app_ready', 'web_app_expand'])
  await click('Закрыть')
  const ask = async () =>
    click(
      (await page.getByRole('button', { name: 'С GPS', exact: true }).getAttribute('aria-pressed')) ===
        'true'
        ? 'Где я'
        : 'С GPS',
    )
  await page.evaluate(() => {
    window.denied = true
  })
  await ask()
  await page
    .getByRole('alert')
    .filter({ hasText: /Разреши доступ/ })
    .waitFor()
  assert(!(await page.evaluate(() => window.bridge.includes('web_app_request_location'))))
  await click('Разрешения')
  assert(await page.evaluate(() => window.bridge.includes('web_app_open_location_settings')))
  await page.evaluate(() => {
    window.denied = false
    window.fakeFix.horizontal_accuracy = null
  })
  const calls = () =>
    page.evaluate(() => window.bridge.filter((n) => n === 'web_app_request_location').length)
  await page.clock.install()
  await ask()
  await page.getByText(/Точность неизвестна.*Уточняем/).waitFor()
  await click('Отменить поиск')
  const cancelled = await calls()
  await page.clock.fastForward(8000)
  assert.equal(await calls(), cancelled)
  const accuracy = (value) =>
    page.evaluate((n) => {
      window.fakeFix.horizontal_accuracy = n
    }, value)
  await accuracy(800)
  await ask()
  await page.getByText(/±800 м.*Уточняем/).waitFor()
  await page.clock.fastForward(6700)
  await page.getByText(/±800 м.*100 м/).waitFor()
  assert.equal((await read()).gps.active, null)
  assert(await page.getByRole('button', { name: 'Получить точку' }).isDisabled())
  assert.equal(await page.getByRole('button', { name: 'Уточнить старт' }).count(), 0)
  await accuracy(80)
  await ask()
  await page.getByText(/±80 м.*Уточняем/).waitFor()
  await accuracy(4)
  await page.clock.fastForward(1600)
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Где я' }).waitFor()
  assert.equal(await page.locator('.start-hint').count(), 0)
  await page.reload()
  await ready()
  await page.waitForFunction(() => window.bridge.includes('web_app_request_location'))
  const fresh = await calls()
  await click('Получить точку')
  assert.equal(await calls(), fresh)
  await page.locator('.walk-line').waitFor()
  const { gps, demo } = await read()
  assert.equal(gps.name, 'Лиса')
  assert.equal(gps.history.length, 0)
  assert.equal(demo.history.length, 3)
  assert.equal(demo.houses.length, 1)
  const { start, points, plan: walk, radius } = gps.active
  assert.deepEqual(start, { lat: 47.227394, lon: 39.749168 })
  assert(distance(start, walk.path[0]) < 1)
  assert(radius >= 500 && radius <= 1000)
  assert.equal(Math.round(distance(start, points[0])), radius)
  await page.reload()
  await ready()
  assert.deepEqual((await read()).gps.active, gps.active)
  assert.deepEqual(await page.evaluate(() => window.bridge), ['web_app_ready', 'web_app_expand'])
  await click('Начать пробежку')
  await page.getByText(/Держи страницу открытой/).waitFor()
  await click('Финишировать')
  await page
    .getByRole('alert')
    .filter({ hasText: /мало измерений/ })
    .waitFor()
  assert.equal((await read()).gps.houses.length, 0)
  const before = await calls()
  await page.evaluate(() => window.Telegram.WebView.receiveEvent('deactivated', {}))
  await page.clock.fastForward(6500)
  assert.equal(await calls(), before)
  await page.evaluate(() => window.Telegram.WebView.receiveEvent('activated', {}))
  // Advance controlled device readings, keeping the real tracker, timer, route and validator.
  async function move({ start, points, radius }) {
    const goal = points[0]
    const steps = Math.ceil(radius / 21)
    for (let i = 1; i <= steps; i++) {
      await page.evaluate(
        ([lat, lon]) => {
          Object.assign(window.fakeFix, { latitude: lat, longitude: lon })
        },
        [
          start.lat + ((goal.lat - start.lat) * i) / steps,
          start.lon + ((goal.lon - start.lon) * i) / steps,
        ],
      )
      await page.clock.fastForward(3100)
    }
    await page.getByText(/Ты у цели/).waitFor()
  }
  await move(gps.active)
  await noDemo()
  await click('Финишировать')
  await page.getByRole('dialog').filter({ hasText: 'Финиш!' }).waitFor()
  const final = await read()
  assert.equal(final.gps.active, null)
  assert.equal(final.gps.history.length, 1)
  assert.equal(final.gps.history[0].meters, radius)
  assert(final.gps.history[0].seconds > 0)
  assert.equal(final.gps.houses.length, 1)
  assert.doesNotMatch(JSON.stringify(final.gps), /"(start|points|plan|path|lat|lon|samples)"/)
  const after = await calls()
  await page.clock.fastForward(10000)
  assert.equal(await calls(), after)
  await click('К карте')
  // The host can keep returning a location without horizontal_accuracy.
  await page.evaluate(({ lat, lon }) => {
    Object.assign(window.fakeFix, { latitude: lat, longitude: lon, horizontal_accuracy: null })
  }, start)
  await ask()
  await page.getByText(/Точность неизвестна.*Уточняем/).waitFor()
  const firstTry = await calls()
  await page.clock.fastForward(1600)
  assert((await calls()) > firstTry)
  await page.clock.fastForward(5100)
  await page.getByText(/Точность неизвестна.*Проверь метку/).waitFor()
  await click('Получить точку')
  await page.locator('.walk-line').waitFor()
  const unranked = (await read()).gps.active
  await click('Начать пробежку')
  await page.getByText(/Точность неизвестна.*Примерная запись/).waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /±0 м/)
  await accuracy(80)
  await move(unranked)
  await click('Финишировать')
  await page.getByRole('dialog').filter({ hasText: 'Расстояние примерное' }).waitFor()
  const approximate = (await read()).gps
  assert.equal(approximate.history[0].precision, 'approximate')
  assert(Math.abs(approximate.history[0].meters - unranked.radius) <= 50)
  assert.equal(approximate.houses.length, 2)
  assert.doesNotMatch(JSON.stringify(approximate), /"(start|points|plan|path|lat|lon|samples)"/)
  await click('К карте')
  await click('Профиль')
  await click('Удалить профиль')
  await click('Удалить данные')
  await page.waitForFunction(() => document.querySelector('.banner-info b')?.textContent === '0 из 24')
  await noDemo()
  assert.equal((await read()).gps.history.length, 0)
  assert.equal((await read()).demo.history.length, 0)
  assert.equal((await read()).gps.name, 'Бегун')
  // Check upgrading existing progress and explicit browser GPS with no native bridge.
  const web = await browser.newPage({
    geolocation: { latitude: 47.227394, longitude: 39.749168, accuracy: 87 },
    permissions: ['geolocation'],
  })
  web.setDefaultTimeout(15000)
  web.on('pageerror', (e) => errors.push(e.message))
  web.on('request', (r) => {
    const u = new URL(r.url())
    if (['data:', 'blob:'].includes(u.protocol)) return
    if (
      r.method() !== 'GET' ||
      u.origin !== new URL(url).origin ||
      u.search ||
      u.pathname.includes('/api/')
    )
      errors.push('Unexpected request ' + u.pathname)
  })
  await web.addInitScript((saved) => {
    const seed = [3250, 5120, 1880].map((meters, i) => ({
      id: 'sample' + i,
      name: ['Театральная площадь', 'Парк Островского', 'Парк Строителей'][i],
      meters,
      created: 1000,
      ended: 1000 + meters * 360,
      status: 'done',
      level: i,
    }))
    const houses = seed.map((r, i) => ({ runId: r.id, id: 'example' + i, slot: [5, 6, 9][i], kind: i }))
    const migrated = {
      ...saved,
      history: [...saved.history, ...seed.reverse()],
      houses: [...saved.houses, ...houses],
    }
    if (!localStorage.getItem('tochka-run:local-v2'))
      localStorage.setItem('tochka-run:demo-v1', JSON.stringify(migrated))
  }, demo)
  await web.goto(url)
  const press = (name) => web.getByRole('button', { name, exact: true }).click()
  await press('Начать с геолокацией')
  const upgraded = await web.evaluate(() => JSON.parse(localStorage.getItem('tochka-run:local-v2')))
  assert.deepEqual(upgraded.demo, demo)
  await web.getByText(/±87 м.*Уточняем/).waitFor()
  await web.context().setGeolocation({ latitude: 47.227394, longitude: 39.749168, accuracy: 5 })
  await web.getByRole('dialog').waitFor({ state: 'hidden' })
  await web.waitForFunction(() => localStorage.getItem('tochka-run:mode') === 'gps')
  await press('Получить точку')
  await web.locator('.walk-line').waitFor()
  await press('Начать пробежку')
  await web.getByText(/Держи страницу открытой/).waitFor()
  await press('Остановить запись')
  await web.getByRole('dialog').getByRole('button', { name: 'Остановить запись' }).click()
  await press('Отказаться от точки')
  await press('Подтвердить отказ')
  await web.getByRole('button', { name: 'Получить точку' }).waitFor()
  const declined = await web.evaluate(() => JSON.parse(localStorage.getItem('tochka-run:local-v2')).gps)
  assert.equal(declined.history[0].status, 'declined')
  assert.equal(declined.active, null)
  assert.doesNotMatch(JSON.stringify(declined), /"(start|points|plan|path|lat|lon|samples)"/)
  // A stationary browser may stop dispatching watch events on arrival.
  await web.clock.install()
  await web.context().setGeolocation({ latitude: 47.227394, longitude: 39.749168, accuracy: 75 })
  await press('Где я')
  await web.getByText(/±75 м.*Уточняем/).waitFor()
  await web.clock.fastForward(6700)
  await web.getByText(/±75 м.*Проверь метку/).waitFor()
  await press('Получить точку')
  await web.locator('.walk-line').waitFor()
  const steps = await web.evaluate(() => {
    const { start, points, radius } = JSON.parse(localStorage.getItem('tochka-run:local-v2')).gps.active
    const count = Math.floor(radius / 65)
    const position = (i) => ({
      coords: {
        latitude: start.lat + ((points[0].lat - start.lat) * i) / count,
        longitude: start.lon + ((points[0].lon - start.lon) * i) / count,
        accuracy: 75,
      },
      timestamp: Date.now(),
    })
    navigator.geolocation.watchPosition = (next) => {
      window.moveToStep = (i) => next(position(i))
      window.moveToStep(0)
      return 3
    }
    window.confirmations = 0
    navigator.geolocation.getCurrentPosition = (next, _error, options) => {
      if (options.maximumAge === 0 && options.enableHighAccuracy) window.confirmations++
      next(position(count))
    }
    return count
  })
  await press('Начать пробежку')
  for (let i = 1; i <= steps; i++) {
    await web.clock.fastForward(12000)
    await web.evaluate((step) => window.moveToStep(step), i)
  }
  await web.getByText(/Подожди ещё один замер/).waitFor()
  assert.equal(await web.evaluate(() => window.confirmations), 0)
  await web.clock.fastForward(2700)
  await web.getByText(/Ты у цели/).waitFor()
  await press('Финишировать')
  await web.getByRole('dialog').filter({ hasText: 'Расстояние примерное' }).waitFor()
  assert.equal(await web.evaluate(() => window.confirmations), 1)
  await web.close()
  assert.deepEqual(errors, [])
  console.log(
    'Проверено',
    url,
    name,
    planned,
    '· Telegram WebView (имитация), профиль, каталог, отказ, два финиша без GPS, дом, текст маршрута, отмена и уточнение GPS, точный и примерный финиши, сброс, перенос профиля и браузерный GPS',
  )
} finally {
  await browser.close()
  server?.close()
}
