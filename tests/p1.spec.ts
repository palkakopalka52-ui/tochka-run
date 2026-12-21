import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { center, distance } from '../shared.ts'
import type { Active, State } from '../shared.ts'

// Run the actual HTTP app in isolation. Only its clock advances with the runner.
// Wait for the OS to assign a loopback port before opening either tab.
function startServer() {
  return new Worker(
    `
      import { parentPort, workerData } from 'node:worker_threads'
      import { tracingChannel } from 'node:diagnostics_channel'
      import { mock } from 'node:test'
      mock.timers.enable({ apis: ['Date'], now: Date.now() })
      tracingChannel('net.server.listen').subscribe({
        asyncEnd({ server }) {
          parentPort.on('message', now => {
            if (now === 'stop') return server.close(() => parentPort.close())
            mock.timers.setTime(now)
            parentPort.postMessage(Date.now())
          })
          parentPort.postMessage(server.address())
        }
      })
      await import(workerData)
    `,
    {
      eval: true,
      execArgv: [],
      env: { PORT: '0', DATABASE: ':memory:' },
      workerData: new URL('../server/index.ts', import.meta.url).href,
    },
  )
}

async function action(tab: Page, button: string): Promise<State> {
  const [response] = await Promise.all([
    tab.waitForResponse('**/api/action?mode=gps'),
    tab.getByRole('button', { name: button, exact: true }).click(),
  ])
  expect(response.ok()).toBe(true)
  return response.json()
}

// Use every bend of the assigned walk. Add fixes on long streets at a constant 3 m/s.
function fixes(run: Active) {
  const points = [run.start, ...run.plan!.path, run.points[0]]
  const samples = [{ ...run.start, time: run.created }]
  for (const [i, to] of points.entries()) {
    if (!i) continue
    const from = points[i - 1]
    const meters = distance(from, to)
    const steps = Math.ceil(meters / 12)
    for (let j = 1; j <= steps; j++) {
      samples.push({
        lat: from.lat + ((to.lat - from.lat) * j) / steps,
        lon: from.lon + ((to.lon - from.lon) * j) / steps,
        time: samples.at(-1)!.time + Math.ceil((1000 * meters) / (3 * steps)),
      })
    }
  }
  return samples
}

test('P1 · две вкладки получают одну цель, GPS-финиш сохраняет результат и дом', async ({
  context,
  page,
}) => {
  const server = startServer()
  try {
    const [address] = await once(server, 'message')
    expect(address.address).toBe('127.0.0.1')
    const url = 'http://127.0.0.1:' + address.port
    await context.setGeolocation({ latitude: center.lat, longitude: center.lon, accuracy: 3 })
    await context.grantPermissions(['geolocation'], { origin: url })
    await page.goto(url)
    await page.getByRole('button', { name: 'Ростов-на-Дону' }).click()
    await page.getByRole('button', { name: /Моё местоположение/ }).click()
    await expect(page.getByRole('button', { name: 'Получить точку' })).toBeEnabled()

    // Both tabs can still draw. The stale tab requests a different radius.
    const other = await context.newPage()
    await other.goto(url)
    await other.getByRole('button', { name: 'Определить старт' }).click()
    await other.getByRole('radio', { name: /Средний/ }).click()
    const first = await action(page, 'Получить точку')
    const run = first.active!
    expect(run.level).toBe(0)
    expect(run.start).toEqual(center)
    expect(run.radius).toBeGreaterThanOrEqual(500)
    expect(run.radius).toBeLessThanOrEqual(2000)
    expect(run.plan!.meters).toBeGreaterThan(0)
    const second = await action(other, 'Получить точку')
    expect(second.active).toEqual(run)
    await other.reload()
    for (const tab of [page, other]) {
      await expect(tab.locator('.destination b')).toHaveText(run.name)
      await expect(tab.getByRole('button', { name: 'Получить точку' })).toHaveCount(0)
    }

    const track = fixes(run)
    const end = track.at(-1)!.time
    const elapsed = end - run.created
    await page.clock.install({ time: run.created })
    await page.evaluate((samples) => {
      // Supply fixes through the browser sensor, keeping the real tracker and both validators.
      navigator.geolocation.watchPosition = (next) => {
        for (const { lat, lon, time } of samples) {
          next({
            coords: { latitude: lat, longitude: lon, accuracy: 3 },
            timestamp: time,
          } as GeolocationPosition)
        }
        return 1
      }
    }, track)
    await page.getByRole('button', { name: 'Начать пробежку' }).click()
    await page.clock.fastForward(elapsed)
    await expect(page.getByRole('status')).toContainText('Ты у цели')
    await expect(page.locator('.live span').nth(1)).not.toHaveText('0 мпройдено')
    await expect(page.locator('.live span').last()).not.toContainText('00:00:00')
    server.postMessage(end)
    expect(await once(server, 'message')).toEqual([end])

    const done = await action(page, 'Финишировать')
    expect(done.active).toBeNull()
    expect(done.houses.map((h) => h.runId)).toEqual([run.id])
    expect(done.history).toHaveLength(1)
    expect(done.history[0]).toMatchObject({
      id: run.id,
      name: run.name,
      status: 'done',
      seconds: Math.round(elapsed / 1000),
      ended: end,
    })
    expect(done.history[0].meters).toBeGreaterThan(run.radius - 50)
    await expect(page.getByRole('dialog')).toContainText('Финиш!')
    const values = await page.locator('.reward .numbers b').allTextContents()
    expect(values).toHaveLength(2)
    await other.reload()
    await other.getByRole('link', { name: 'История' }).click()
    await expect(other.getByText('Личная история GPS-забегов')).toBeVisible()
    const row = other.locator('.list li')
    await expect(row).toHaveCount(1)
    await expect(row.locator('b')).toHaveText(run.name)
    await expect(row.locator('strong')).toHaveText(values[0])
    await expect(row.locator('.right small')).toHaveText(values[1])
  } finally {
    if (server.threadId !== -1) {
      const closed = once(server, 'exit')
      server.postMessage('stop')
      await closed
    }
  }
})
