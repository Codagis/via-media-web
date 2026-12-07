import { useEffect, useState } from 'react'
import { create } from 'zustand'

/**
 * Relógio da app. Em produção é o do dispositivo (o servidor grava sempre o received_at dele).
 * Na demonstração acompanha o relógio simulado do backend, para os gatilhos de 48h/24h fazerem sentido.
 */
export const useClock = create<{ offsetMs: number; setServerNow: (iso: string) => void }>((set) => ({
  offsetMs: 0,
  setServerNow: (iso) => set({ offsetMs: Date.parse(iso) - Date.now() }),
}))

export const deviceNow = () => Date.now() + useClock.getState().offsetMs
export const deviceNowIso = () => new Date(deviceNow()).toISOString()

export function useNow(tickMs = 30_000) {
  const offset = useClock((s) => s.offsetMs)
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    setNow(Date.now() + offset)
    const t = setInterval(() => setNow(Date.now() + offset), tickMs)
    return () => clearInterval(t)
  }, [offset, tickMs])
  return now
}
