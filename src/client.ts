export const staticDemo = import.meta.env.MODE === 'pages'
export const km = (m: number) => (m / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
export const len = (m: number) => (m < 1000 ? Math.round(m) + ' м' : km(m) + ' км')
export const time = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')

export async function api<T>(url: string, body?: unknown): Promise<T> {
  if (import.meta.env.MODE === 'pages') {
    const { demoApi } = await import('./demo.ts')
    return (await demoApi(url, body)) as T
  }
  const res = await fetch('/api/' + url, {
    headers: { 'X-RunQuest': '1', 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Не удалось выполнить запрос.')
  return data
}
