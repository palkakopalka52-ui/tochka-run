import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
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
    window.TelegramWebviewProxy = { postEvent: (name) => window.bridge.push(name) }
    Object.defineProperty(navigator, 'geolocation', {
      get() {
        throw Error('GPS must be disabled in Pages')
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
  await click('Начать демозабег')
  await click('Сразу к финишу')
  assert.equal(await page.locator('.reward .numbers b').first().innerText(), planned)
  await click('Поставить дом')
  await click('Свободный участок 1')
  await page.locator('.plot.built').nth(3).waitFor()
  await page.reload()
  await page.locator('.plot.built').nth(3).waitFor()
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
  await click('Начать демозабег')
  await click('Сразу к финишу')
  await click('К карте')
  await page.getByRole('link', { name: 'История' }).click()
  await page.getByText(literal, { exact: true }).waitFor()
  assert.equal(await page.locator('#root script').count(), 0)
  await page.getByRole('link', { name: 'Пробежка' }).click()
  await click('Профиль')
  await click('Сбросить демо')
  await click('Удалить данные')
  await page.waitForFunction(() => document.querySelector('.banner-info b')?.textContent === '3 из 10')
  assert.deepEqual(errors, [])
  console.log(
    'Проверено',
    url,
    name,
    planned,
    '· Telegram WebView (имитация), отказ, два финиша, установка дома, текст маршрута, сброс демо',
  )
} finally {
  await browser.close()
  server?.close()
}
