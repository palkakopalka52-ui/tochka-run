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
