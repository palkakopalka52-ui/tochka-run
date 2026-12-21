type C = CanvasRenderingContext2D
export function box(c: C, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color
  c.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h))
}
export function oval(c: C, x: number, y: number, rx: number, ry: number, color: string) {
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.round(Math.sqrt(1 - (dy * dy) / (ry * ry)) * rx)
    box(c, x - w, y + dy, w * 2 + 1, 1, color)
  }
}
export function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}
