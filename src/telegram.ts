import type { Sample } from '../shared.ts'

// Telegram's native bridge. No remote SDK, account information or bot credentials.
type Reply = {
  available?: boolean
  access_requested?: boolean
  access_granted?: boolean
  latitude?: number
  longitude?: number
  horizontal_accuracy?: number | null
}
type Receiver = (name: string, value: unknown) => void
const host = globalThis.window as Window & {
  TelegramWebviewProxy?: { postEvent: (name: string, data: string) => void }
  Telegram?: { WebView?: { receiveEvent: Receiver } }
  TelegramGameProxy?: { receiveEvent: Receiver }
  TelegramGameProxy_receiveEvent?: Receiver
}
let native = false
let inactive = false
const origin = 'https://web.telegram.org'
let pending: { event: string; complete: (data: Reply) => void } | undefined
const receive: Receiver = (name, value) => {
  if (name === 'activated' || name === 'deactivated') {
    inactive = name === 'deactivated'
    window.dispatchEvent(new Event('tochka-visibility'))
    return
  }
  if (name !== pending?.event || !value || typeof value !== 'object') return
  pending.complete(value)
}
function send(event: string) {
  if (host.TelegramWebviewProxy) host.TelegramWebviewProxy.postEvent(event, '{}')
  else if (window.parent !== window)
    window.parent.postMessage(JSON.stringify({ eventType: event, eventData: {} }), origin)
}
export function openMiniApp() {
  const values = new URLSearchParams(location.hash.slice(1))
  const launched = values.has('tgWebAppVersion') || values.has('tgWebAppData')
  if (launched) history.replaceState(null, '', location.pathname + '#run')
  // An in-place refresh removes the fragment but preserves the mobile bridge.
  if (!launched && !host.TelegramWebviewProxy) return
  const version = values.get('tgWebAppVersion')
  native = !!host.TelegramWebviewProxy && (!version || parseInt(version, 10) >= 8)
  if (native) {
    host.Telegram ??= {}
    host.Telegram.WebView = { receiveEvent: receive }
    host.TelegramGameProxy = { receiveEvent: receive }
    host.TelegramGameProxy_receiveEvent = receive
  }
  try {
    send('web_app_ready')
    send('web_app_expand')
  } catch {
    native = false
  }
}
export const isForeground = () => !globalThis.document?.hidden && !inactive
export const telegramGPS = () => native
export function openLocationSettings() {
  try {
    if (native) send('web_app_open_location_settings')
  } catch {
    // Older clients may not implement the settings screen.
  }
}
export class LocationTimeout extends Error {}
function request(event: string, reply: string, signal: AbortSignal, timeout: number) {
  return new Promise<Reply>((resolve, reject) => {
    if (signal.aborted || pending) return reject(new Error('Запрос GPS уже завершён или выполняется.'))
    const timer = window.setTimeout(() => finish(), timeout)
    const abort = () => finish()
    function finish(data?: Reply) {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      pending = undefined
      if (data) resolve(data)
      else reject(new LocationTimeout('Нет ответа от Telegram. Проверь геолокацию и попробуй снова.'))
    }
    signal.addEventListener('abort', abort, { once: true })
    pending = { event: reply, complete: finish }
    try {
      send(event)
    } catch {
      finish()
    }
  })
}
const denied = 'Разреши доступ к геопозиции в настройках Telegram.'
export async function checkTelegramGPS(signal: AbortSignal) {
  if (!native) return false
  const status = await request('web_app_check_location', 'location_checked', signal, 5000)
  if (status.access_requested && !status.access_granted) throw Error(denied)
  if (!status.available) throw Error('Telegram не видит GPS. Проверь геолокацию на устройстве.')
  return true
}
export async function telegramFix(signal: AbortSignal): Promise<Sample> {
  const fix = await request('web_app_request_location', 'location_requested', signal, 20000)
  if (!fix.available) throw Error(denied)
  const { latitude: lat, longitude: lon } = fix
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    throw Error('Нет координат. Проверь GPS и повтори.')
  const accuracy = fix.horizontal_accuracy ?? 0
  if (!Number.isFinite(accuracy) || accuracy < 0)
    throw Error('Telegram вернул неверную погрешность GPS. Повтори запрос.')
  return { lat, lon, accuracy, time: Date.now() }
}
