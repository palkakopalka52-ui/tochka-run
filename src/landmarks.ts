import { box, oval } from './pixel.ts'

const ink = '#393044'
const ivory = '#fff2ca'
const honey = '#ffbd47'
const slate = '#304962'
const coral = '#eb5342'
const berry = '#9b334b'
const jade = '#218883'
const pine = '#175666'

// The origin of a 44 × 44 sprite is the middle of its doorstep. Keep all
// decoration in this frame so the same drawing fits a plot or a collection tile.
export function landmark(c: CanvasRenderingContext2D, x: number, y: number, kind: number) {
  c.save()
  c.translate(x, y)
  const b = (x: number, y: number, w: number, h: number, color: string) => box(c, x, y, w, h, color)
  const o = (x: number, y: number, rx: number, ry: number, color: string) => oval(c, x, y, rx, ry, color)
  const shell = (x: number, y: number, w: number, h: number, color: string, side: string) => {
    b(x, y, w, h, ink)
    b(x + 1, y + 1, w - 2, h - 2, color)
    b(x + w - 1 - Math.floor(w / 5), y + 1, Math.floor(w / 5), h - 2, side)
    b(x + 1, y + 1, w - 2, 1, ivory)
  }
  function roof(x: number, y: number, half: number, h: number, tile: string, shadow: string) {
    for (let j = 0; j < h; j++) {
      const w = Math.round(((j + 1) * half) / h)
      b(x - w, y + j - h, 2 * w + 1, 2, ink)
      b(x - w + 1, y + j - h, w, 1, tile)
      b(x + 1, y + j - h, w - 1, 1, shadow)
      b(x - w + 1, y + j - h, 1, 1, ivory)
    }
  }
  function door(x: number, y = 0, color = '#ad5837') {
    shell(x - 3, y - 10, 7, 10, color, ink)
    b(x - 1, y - 7, 3, 3, '#90e4ee')
    b(x + 1, y - 3, 1, 1, honey)
    b(x - 4, y - 1, 9, 1, ivory)
  }
  function window(x: number, y: number, w = 5, h = 6) {
    b(x, y, w, h, slate)
    b(x + 1, y + 1, w - 2, h - 3, '#64bfd7')
    b(x + 1, y + 1, 1, h - 4, '#caf4fe')
    b(x - 1, y + h, w + 2, 1, ivory)
  }
  function awning(y: number, color: string, shade: string) {
    b(-16, y, 32, 6, ink)
    for (let i = 0; i < 8; i++) {
      const x = -16 + i * 4
      b(x, y, 4, 3, i % 2 ? ivory : color)
      b(x, y + 3, 4, 1, i % 2 ? '#f5c99b' : shade)
      b(x + 1, y + 4, 2, 1, i % 2 ? '#f5c99b' : shade)
    }
  }
  function shrub(x: number, y: number, size: number, color: string) {
    o(x, y, size, size, '#29584e')
    o(x, y - 1, size, size - 1, '#3f9952')
    o(x - 1, y - 2, size - 1, size - 2, color)
    b(x - size + 2, y - 3, 2, 1, '#d6f079')
  }
  o(0, 0, 18, 2, '#579542')
  switch (kind) {
    case 10: // Bakery, a pretzel-shaped sign above a striped canopy.
      shell(-14, -20, 29, 21, '#ffd386', '#b55c38')
      door(-6, 0, jade)
      window(0, -10, 12, 8)
      for (let j = 0; j < 3; j++) {
        b(1 + j * 3, -6, 2, 3, '#db752d')
        b(1 + j * 3, -7, 2, 2, '#ffdd6d')
      }
      awning(-16, coral, berry)
      for (const [radius, color] of [
        [6, ink],
        [5, '#d46827'],
        [4, honey],
        [2, ink],
      ] as const) {
        for (const u of [-4, 4]) o(u, -25, radius, radius, color)
      }
      for (let i = -7; i <= 7; i++) {
        b(i, -20 - Math.floor(Math.abs(i) / 2), 1, 3, '#dc7627')
        b(i, -20 - Math.floor(Math.abs(i) / 2), 1, 1, '#ffd77d')
      }
      break
    case 11: // Treehouse with a rope ladder.
      for (const [x, y, r] of [
        [-10, -22, 9],
        [10, -20, 9],
        [5, -29, 9],
        [-6, -27, 10],
      ])
        shrub(x, y, r, '#81c842')
      shell(-4, -18, 10, 19, '#a95837', '#744332')
      shell(-9, -23, 19, 13, '#ffbb60', '#bb6745')
      roof(0, -23, 14, 9, coral, berry)
      window(-5, -19, 7, 6)
      shell(-15, -12, 30, 4, '#db873f', '#814233')
      for (let i = 0; i < 5; i++) b(7, -9 + i * 2, 8, 1, '#915430')
      for (const x of [7, 14]) b(x, -10, 1, 11, ivory)
      shrub(-9, -3, 4, '#87cf4d')
      break
    case 12: // Observatory.
      o(0, -19, 14, 14, ink)
      o(0, -19, 13, 13, '#316aa3')
      o(-3, -21, 10, 11, '#57b0d7')
      o(-5, -24, 7, 6, '#80e4e6')
      for (let j = 0; j < 14; j++) {
        const y = -25 - Math.floor(j * 0.61)
        b(2 + j, y, 2, 7, ink)
        b(2 + j, y + 1, 2, 4, '#ac78dc')
        b(2 + j, y + 1, 2, 1, ivory)
      }
      shell(14, -36, 5, 10, '#7964b3', '#554787')
      shell(-14, -18, 29, 19, '#ebdcfe', '#9a8dbe')
      shell(-16, -19, 33, 5, '#7668a8', '#453675')
      for (const x of [-10, 6]) window(x, -11)
      door(0, 0, '#574575')
      break
    case 13: // Firehouse.
      shell(-16, -18, 24, 19, coral, berry)
      shell(5, -30, 12, 31, '#df4a39', '#a42e38')
      shell(3, -29, 16, 5, ivory, honey)
      roof(11, -29, 8, 7, '#577790', slate)
      for (const y of [-21, -13]) window(8, y, 5, 5)
      shell(-14, -14, 18, 15, '#b6bac1', '#838591')
      for (let i = 0; i < 4; i++) b(-13, -12 + i * 3, 15, 1, ivory)
      for (let i = 0; i < 3; i++) b(-12 + i * 5, -11, 3, 2, slate)
      b(-9, -21, 7, 3, ink)
      b(-8, -22, 5, 3, honey)
      b(-7, -22, 2, 1, ivory)
      break
    case 14: // Florist.
      shell(-13, -21, 27, 22, '#fef4d4', '#e4bc88')
      door(0, 0, jade)
      awning(-16, '#fc7ca7', '#be3f75')
      b(-1, -30, 3, 12, pine)
      for (const x of [-5, 5]) o(x, -22, 4, 2, '#419749')
      for (const [x, y] of [
        [-5, -30],
        [5, -30],
        [0, -25],
        [0, -34],
      ]) {
        o(x, y, 4, 4, '#c44672')
        o(x, y - 1, 4, 3, '#ff93b9')
      }
      o(0, -30, 3, 3, honey)
      b(-2, -32, 3, 2, ivory)
      for (const x of [-11, 11]) {
        shell(x - 4, -6, 9, 7, '#d7713e', '#a34c3a')
        shrub(x, -7, 4, '#89cd4d')
        for (const j of [-3, 0, 3]) o(x + j, j ? -9 : -11, 1, 1, j === 3 ? honey : j ? coral : ivory)
      }
      break
    case 15: // Clock tower.
      shell(-9, -28, 19, 29, '#ffc471', '#dc7945')
      shell(-11, -28, 23, 4, '#e29444', '#b95741')
      roof(0, -28, 11, 10, jade, pine)
      b(0, -40, 1, 4, ink)
      b(1, -40, 5, 3, coral)
      o(0, -18, 8, 8, ink)
      o(0, -18, 7, 7, ivory)
      for (const [x, y] of [
        [0, -24],
        [0, -12],
        [6, -18],
        [-6, -18],
      ])
        b(x, y, 1, 1, slate)
      b(-1, -22, 2, 5, ink)
      b(0, -18, 4, 2, ink)
      door(0)
      break
    case 16: // Mushroom.
      o(0, -9, 12, 11, ink)
      o(0, -9, 11, 10, '#e9b46b')
      o(-2, -9, 9, 10, ivory)
      door(0, 0, '#994d4a')
      for (const x of [-8, 5]) window(x, -11, 4, 5)
      o(0, -20, 18, 10, ink)
      o(0, -20, 17, 9, berry)
      o(-1, -24, 15, 10, coral)
      o(-7, -26, 7, 5, '#fc7748')
      for (const [x, y, r] of [
        [-11, -22, 3],
        [2, -19, 3],
        [9, -27, 2],
        [-3, -30, 2],
        [13, -20, 1],
      ])
        o(x, y, r, r, ivory)
      break
    case 17: // Conservatory.
      shell(-16, -17, 33, 18, '#8be2d3', '#59b8bb')
      o(0, -17, 16, 15, pine)
      o(0, -17, 15, 14, '#87e2d9')
      for (const x of [-14, -8, 6, 12]) {
        shrub(x, -6, 4, '#96d159')
        b(x, -13, 1, 7, pine)
        o(x, -13, 2, 2, x < 0 ? coral : honey)
      }
      for (let j = -13; j <= 13; j += 6.5) {
        const top = -17 - Math.floor(Math.sqrt(15 ** 2 - j * j))
        b(j, top, 1, -top, pine)
        b(j + 1, top + 1, 1, -top - 1, ivory)
      }
      for (const y of [-24, -18, -3]) b(y === -24 ? -14 : -17, y, y === -24 ? 29 : 35, 2, pine)
      door(0, 0, jade)
      break
    case 18: // Pagoda.
      b(0, -39, 1, 10, ink)
      o(0, -37, 1, 1, honey)
      for (let i = 0; i < 3; i++) {
        const w = 8 + i * 3,
          y = -33 + 11 * i
        shell(-w + 2, y, 2 * w - 3, 12, coral, berry)
        for (let x = -w + 4; x < w - 2; x += 4) b(x, y + 5, 2, 5, honey)
        roof(0, y + 3, w + 4, 6, jade, pine)
        for (const x of [-w - 4, w + 2]) b(x, y + 1, 3, 2, slate)
        b(-w - 1, y + 4, 2 * w + 3, 1, honey)
      }
      door(0, 0, berry)
      break
    case 19: // Cinema.
      shell(-16, -20, 33, 21, '#674d9a', '#432d63')
      for (const x of [-13, -9, 6, 10]) b(x, -10, 3, 8, '#f58cba')
      door(0, 0, '#653678')
      shell(-12, -27, 25, 12, '#a565bb', '#573674')
      shell(-18, -18, 37, 8, '#d54266', '#9b364d')
      for (let x = -16; x <= 16; x += 4) b(x, -15, 2, 2, ivory)
      const star = [0, 1, 1, 2, 2, 8, 7, 6, 5, 4, 4, 4, 5, 5, 5]
      for (const [i, w] of star.entries()) {
        b(-w - 1, -35 + i, 2 * w + 3, 2, ink)
        b(-w, -35 + i, 2 * w + 1, 1, honey)
        if (i > 10) b(10 - i, -35 + i, 2 * (i - 10) + 1, 1, '#674d9a')
      }
      break
    case 20: // Bike shop.
      shell(-15, -19, 31, 20, '#69cccd', jade)
      awning(-17, honey, '#df7936')
      door(0, 0, slate)
      window(-12, -10, 6, 7)
      window(7, -10, 6, 7)
      for (const x of [-8, 8]) {
        o(x, -25, 6, 6, ink)
        o(x, -25, 4, 4, ivory)
        o(x, -25, 3, 3, '#92dced')
      }
      b(-8, -26, 9, 2, coral)
      b(-4, -31, 10, 2, coral)
      for (let i = 0; i < 7; i++) {
        b(-9 + i, -26 - i, 2, 2, coral)
        b(-2 + i, -26 - i, 2, 2, coral)
        b(-5 + Math.floor(i * 0.55), -32 + i, 2, 2, coral)
        b(4 + Math.floor(i * 0.55), -32 + i, 2, 2, coral)
      }
      for (const x of [-7, 3]) b(x, -33, 6, 2, ink)
      break
    case 21: // Railway station.
      shell(-18, -16, 37, 17, '#ffc973', '#d88744')
      shell(-20, -19, 41, 5, jade, pine)
      for (const x of [-16, -11, 8, 13]) window(x, -11, 4, 9)
      shell(-8, -24, 17, 25, ivory, '#dca95e')
      roof(0, -24, 11, 7, jade, pine)
      o(0, -14, 6, 7, slate)
      b(-6, -14, 13, 14, slate)
      for (const x of [-4, 1]) b(x, -14, 4, 12, '#57b6cc')
      b(-4, -16, 9, 1, ivory)
      b(0, -21, 1, 6, ivory)
      b(0, -38, 1, 8, ink)
      b(1, -38, 9, 5, coral)
      b(1, -38, 5, 1, '#ff995a')
      break
    case 22: // Houseboat.
      o(0, 0, 20, 3, '#4aa9d0')
      shell(-12, -20, 25, 15, ivory, '#d4ab85')
      b(-15, -21, 30, 3, slate)
      for (const x of [-9, -3, 3]) window(x, -16, 5, 6)
      shell(-7, -31, 15, 12, '#ffdd8a', '#c98d5c')
      b(-9, -31, 18, 3, coral)
      window(-4, -27, 9, 5)
      b(0, -38, 1, 7, ink)
      b(1, -38, 7, 4, coral)
      for (let i = 0; i < 9; i++) {
        b(-19 + i, -9 + i, 39 - i * 2, 1, ink)
        b(-18 + i, -9 + i, 37 - i * 2, 1, i < 2 ? ivory : i < 6 ? '#358ab6' : slate)
      }
      for (const x of [-10, 10]) {
        o(x, -8, 4, 4, coral)
        o(x, -8, 2, 2, ivory)
        o(x, -8, 1, 1, ink)
      }
      break
    case 23: // Balloon house.
      for (const x of [-8, 7]) b(x, -28, 2, 20, ink)
      for (const [x, y, body, side] of [
        [-10, -24, jade, pine],
        [10, -24, honey, '#d8782a'],
        [0, -29, coral, berry],
      ] as const) {
        o(x, y, 9, 10, ink)
        o(x, y, 8, 9, side)
        o(x - 2, y - 1, 6, 8, body)
        b(x - 5, y - 6, 2, 3, ivory)
        b(x - 2, y + 9, 5, 2, side)
      }
      shell(-9, -11, 19, 11, '#ffcd72', '#c3663c')
      roof(0, -11, 12, 7, '#458ac6', slate)
      window(-6, -8, 4, 5)
      door(3, 0, coral)
      break
  }
  c.restore()
}
