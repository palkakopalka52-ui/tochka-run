type C = CanvasRenderingContext2D
type Spot = { x: number; y: number }

// A quarter-turn has eight steps. Project a 3D model once per angle into a
// sprite sheet. All variants share the same camera as the 2:1 street grid.
const angles = 32
const size = 28
const colours = [
  ['#ff533c', '#ce3029', '#ff8864'],
  ['#ffc427', '#eb8718', '#ffe674'],
  ['#298fea', '#1c59ab', '#6edbff'],
  ['#fdf7df', '#c4cbd0', '#fbffff'],
]
const ink = '#292339'

function model(c: C, style: number, angle: number) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const [body, shade, light] = colours[style]
  type Vertex = [number, number, number]
  function point([x, y, z]: Vertex) {
    return { x: x * cos - y * sin, y: (x * sin + y * cos) * 0.5 - z }
  }
  function face(colour: string, corners: Vertex[], stroke = 0) {
    c.beginPath()
    for (const v of corners) {
      const p = point(v)
      c.lineTo(p.x, p.y)
    }
    c.closePath()
    c.fillStyle = colour
    c.fill()
    if (stroke) {
      c.lineJoin = 'round'
      c.lineWidth = stroke
      c.strokeStyle = ink
      c.stroke()
    }
  }
  function roof(z: number, a: number, b: number, half: number, colour: string, stroke = 0) {
    face(
      colour,
      [
        [a, -half, z],
        [b, -half, z],
        [b, half, z],
        [a, half, z],
      ],
      stroke,
    )
  }
  const front = sin >= 0
  const side = cos >= 0 ? 1 : -1
  const bumper = front ? 9 : -9
  const van = style === 3
  const rear = van ? -8 : -5.5
  const top = van ? 10 : 8.5
  const topColour = style === 0 ? '#fff5cd' : light
  // Ground shadow and wheels on the far side.
  roof(0, -9, 10, 5, '#27203780')
  roof(0, -8, 9, 4.7, '#27203788')
  function wheel(x: number, direction: number) {
    const p = point([x, direction * 4.2, 1.9])
    const r = Math.max(0.65, Math.abs(cos))
    c.save()
    c.translate(p.x, p.y)
    c.transform(r, Math.sign(cos) * sin * 0.43, 0, 1, 0, 0)
    for (const [radius, colour] of [
      [2.28, ink],
      [1.2, '#d0e7e8'],
      [0.6, '#626877'],
    ] as const) {
      c.beginPath()
      c.arc(0, 0, radius, 0, Math.PI * 2)
      c.fillStyle = colour
      c.fill()
    }
    c.restore()
  }
  for (const x of [-5.8, 5.8]) wheel(x, -side)
  const outer = 4.4 * side
  function panel(x: number, y: number, a: number, b: number, colour: string) {
    face(colour, [
      [x, outer, a],
      [x, outer, b],
      [y, outer, b],
      [y, outer, a],
    ])
  }
  function end(a: number, b: number, low: number, high: number, colour: string, stroke = 0) {
    face(
      colour,
      [
        [bumper, a, low],
        [bumper, a, high],
        [bumper, b, high],
        [bumper, b, low],
      ],
      stroke,
    )
  }
  // Bodywork, sill, headlights, bumpers and registration.
  face(
    shade,
    [
      [-9, outer, 1.6],
      [9, outer, 1.6],
      [9, outer, 5],
      [-9, outer, 5],
    ],
    1,
  )
  panel(-8.8, 8.8, 2.7, 4.75, body)
  panel(-1, 0.2, 3.8, 4.3, ink)
  end(-4.4, 4.4, 1.65, 5, body, 1)
  end(-4.2, 4.2, 2, 2.8, ink)
  end(-1.5, 1.5, 2, 2.9, '#fff8c6')
  if (front) end(-1.75, 1.75, 3.1, 4, ink)
  for (const i of [-1, 1]) {
    end(2.1 * i, 4.2 * i, 3.2, 4.9, front ? '#fff7a1' : '#9e203d')
    end(2.55 * i, 3.95 * i, 3.7, 4.55, front ? '#ffffee' : '#ff553b')
  }
  roof(5, -9, 9, 4.4, body, 0.7)
  roof(5, 6.1, 8.35, 3.75, light)
  for (const x of [-5.8, 5.8]) wheel(x, side)
  // Windows under the roof eaves. Shade the back window more than the windshield.
  const base = side * 4,
    eave = side * 3.65
  face(
    '#213548',
    [
      [-7.55, base, 5],
      [5.75, base, 5],
      [2.65, eave, top],
      [rear, eave, top],
    ],
    0.85,
  )
  face('#4b9abb', [
    [0, base, 5.5],
    [4.6, base, 5.5],
    [2.2, eave, top - 0.4],
    [0, eave, top - 0.4],
  ])
  face(van ? shade : '#34738e', [
    [-6.85, base, 5.5],
    [-1.2, base, 5.5],
    [-1.2, eave, top - 0.35],
    [rear + 0.6, eave, top - 0.35],
  ])
  const a = front ? 5.75 : -7.55,
    b = front ? 2.65 : rear
  face(
    front ? '#296280' : '#273b50',
    [
      [a, -4, 5],
      [a, 4, 5],
      [b, 3.65, top],
      [b, -3.65, top],
    ],
    0.8,
  )
  face(front ? '#80dff4' : '#437396', [
    [a, -3.45, 5.7],
    [a, -1.7, 5.7],
    [b, 0, top - 0.3],
    [b, -3, top - 0.3],
  ])
  roof(top, rear, 2.65, 3.65, topColour, 0.85)
  if (style === 1) {
    // Taxi lamp.
    roof(top + 1, -2, 0, 1.9, ink)
    roof(top + 1.6, -2, 0, 1.9, '#fffad2')
  }
}

let sheet: HTMLCanvasElement | undefined
const populated = new Set<number>()
function sprite(c: C, x: number, y: number, style: number, angle: number) {
  if (!sheet) {
    sheet = document.createElement('canvas')
    sheet.width = size * 2 * angles
    sheet.height = size * 2 * colours.length
  }
  const frame = (Math.round((angle * angles) / (Math.PI * 2)) + angles) % angles
  const key = style * angles + frame
  const u = frame * size * 2,
    v = style * size * 2
  if (!populated.has(key)) {
    const ctx = sheet.getContext('2d')!
    ctx.setTransform(2, 0, 0, 2, u + size, v + size + 7)
    model(ctx, style, (frame * Math.PI * 2) / angles)
    populated.add(key)
  }
  c.drawImage(sheet, u, v, size * 2, size * 2, x - size / 2, y - size / 2 - 3.5, size, size)
}

// Each street is one time unit. Follow the centre line and take the last
// fifth of each segment into a quadratic bend, turning the car with its tangent.
export function drive(c: C, loop: Spot[], progress: number, style: number) {
  const n = loop.length
  const i = Math.round(progress)
  const a = loop[(i + n - 1) % n],
    corner = loop[i % n],
    b = loop[(i + 1) % n]
  const dt = progress - i
  const radius = 0.2
  const t = Math.max(0, Math.min(1, (dt + radius) / (2 * radius)))
  const enter = dt < -radius ? -dt : radius * (1 - t) ** 2
  const leave = dt > radius ? dt : radius * t ** 2
  const ax = corner.x - a.x,
    ay = corner.y - a.y,
    bx = b.x - corner.x,
    by = b.y - corner.y
  const x = corner.x - ax * enter + bx * leave
  const y = corner.y - ay * enter + by * leave
  const angle = Math.atan2(2 * (ay * (1 - t) + by * t), ax * (1 - t) + bx * t)
  sprite(c, x, y, style % colours.length, angle)
}
