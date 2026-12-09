import { useCallback, useRef, useState } from 'react'

/** Chave pública do site no Cloudflare Turnstile. Sem ela, o anti-bot está desligado (como na API, por omissão). */
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

interface TurnstileApi {
  render(
    el: HTMLElement,
    options: { sitekey: string; language?: string; callback: (token: string) => void; 'expired-callback': () => void; 'error-callback': () => void },
  ): string
  reset(id: string): void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile indisponível')))
    s.onerror = () => {
      loading = null
      reject(new Error('Turnstile indisponível'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/**
 * Anti-bot do cadastro público (Cloudflare Turnstile). `ref` vai no elemento onde o desafio aparece; o `token`
 * segue no pedido em `captchaToken`. Cada token só serve uma vez: depois de um pedido recusado, `reset`.
 */
export function useTurnstile() {
  const [token, setToken] = useState('')
  const [failed, setFailed] = useState(false)
  const widget = useRef<string | null>(null)
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el || !SITE_KEY || widget.current) return
    loadTurnstile()
      .then((t) => {
        widget.current = t.render(el, {
          sitekey: SITE_KEY,
          language: 'pt',
          callback: setToken,
          'expired-callback': () => setToken(''),
          'error-callback': () => setToken(''),
        })
      })
      .catch(() => setFailed(true))
  }, [])
  const reset = useCallback(() => {
    if (widget.current) window.turnstile?.reset(widget.current)
    setToken('')
  }, [])
  return { enabled: !!SITE_KEY, ref, token, failed, reset }
}
