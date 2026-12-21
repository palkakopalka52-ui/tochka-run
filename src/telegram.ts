// The demo has no account link. Never send or store Telegram launch data.
export function openMiniApp() {
  const values = new URLSearchParams(location.hash.slice(1))
  if (!values.has('tgWebAppVersion') && !values.has('tgWebAppData')) return
  history.replaceState(null, '', location.pathname + '#run')
  const proxy = (
    window as Window & { TelegramWebviewProxy?: { postEvent: (name: string, data: string) => void } }
  ).TelegramWebviewProxy
  for (const name of ['web_app_ready', 'web_app_expand']) {
    try {
      if (proxy) proxy.postEvent(name, '{}')
      else if (window.parent !== window) {
        const message = JSON.stringify({ eventType: name, eventData: {} })
        window.parent.postMessage(message, 'https://web.telegram.org')
      }
    } catch {
      /* If a client has no usable bridge, the web app remains usable. */
    }
  }
}
