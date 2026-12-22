import { test, expect } from '@playwright/test'

test('Дача в каталоге сохраняет чёткую пиксельную сетку после переключения дома', async ({ page }) => {
  await page.goto('/#city')
  await page.getByRole('button', { name: /Посмотреть Дача/ }).click()
  const card = page.locator('canvas.postcard')
  await expect(card).toHaveCSS('image-rendering', 'pixelated')
  await page.getByRole('button', { name: 'Следующий дом' }).click()
  await page.getByRole('button', { name: 'Предыдущий дом' }).click()
  await expect(page.locator('#catalogue-title')).toHaveText('Дача')
  // Each sprite pixel occupies one flat-colour 3x3 block. Check an interior
  // rectangle of the façade where windows and shutters meet the wall.
  const uniform = await card.evaluate((node) => {
    const canvas = node as HTMLCanvasElement
    const { data } = canvas.getContext('2d')!.getImageData(140 - 30, 142 - 36, 60, 30)
    const pixels = new Uint32Array(data.buffer)
    const palette = new Set(pixels)
    for (let y = 0; y < 30; y++)
      for (let x = 0; x < 60; x++) {
        if (pixels[y * 60 + x] !== pixels[(y - (y % 3)) * 60 + x - (x % 3)]) return false
      }
    return palette.size > 5
  })
  expect(uniform).toBe(true)
})

test('Анимация города останавливается под карточкой и по нажатию паузы', async ({ page }) => {
  await page.addInitScript(() => {
    const canvas = CanvasRenderingContext2D.prototype
    const clear = canvas.clearRect
    canvas.clearRect = function (...args) {
      if (this.canvas.closest('.scene-plane')) {
        const node = this.canvas
        node.dataset.frames = String(Number(node.dataset.frames || 0) + 1)
      }
      clear.apply(this, args)
    }
  })
  await page.goto('/#city')
  const canvas = page.locator('.scene-plane canvas').last()
  const frames = async () => Number(await canvas.getAttribute('data-frames'))
  const checkPaused = async () => {
    const old = await frames()
    await page.evaluate(async () => {
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    expect(await frames()).toBe(old)
    return old
  }
  await expect.poll(frames).toBeGreaterThan(2)
  await page.getByRole('button', { name: /Посмотреть Дача/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  const covered = await checkPaused()
  await page.getByRole('button', { name: 'Закрыть' }).click()
  await expect.poll(frames).toBeGreaterThan(covered)
  await page.getByRole('button', { name: 'Остановить анимацию' }).click()
  const paused = await checkPaused()
  await page.getByRole('button', { name: 'Включить анимацию' }).click()
  await expect.poll(frames).toBeGreaterThan(paused)
})
