import type { Notification, NotificationInbox } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { PAGE_SIZE, queryFromParams, unreadLabel, withAllRead, withRead } from './notifications'

const n = (id: string, read = false, over: Partial<Notification> = {}): Notification => ({
  id,
  at: '2026-12-10T20:00:00Z',
  title: `Aviso ${id}`,
  body: 'Texto',
  link: `/agency/campaigns/${id}`,
  read,
  ...over,
})

const inbox = (content: Notification[], unread: number): NotificationInbox => ({
  unread,
  content,
  page: 0,
  size: PAGE_SIZE,
  totalElements: content.length,
  totalPages: 1,
})

/** T-01.02 · critério 2: ao clicar, a notificação fica lida e o contador do sino desce. */
describe('withRead', () => {
  it('marca a notificação clicada e desce o contador um', () => {
    const next = withRead(inbox([n('a'), n('b'), n('c', true)], 5), 'b')
    expect(next.unread).toBe(4)
    expect(next.content.map((x) => x.read)).toEqual([false, true, true])
  })

  it('não muda nada numa já lida nem numa que não está na página', () => {
    const before = inbox([n('a', true)], 3)
    expect(withRead(before, 'a')).toBe(before)
    expect(withRead(before, 'zzz')).toBe(before)
  })

  it('o contador nunca fica negativo', () => {
    expect(withRead(inbox([n('a')], 0), 'a').unread).toBe(0)
  })
})

describe('withAllRead', () => {
  it('marca todas e põe o contador a zero', () => {
    const next = withAllRead(inbox([n('a'), n('b', true)], 7))
    expect(next.unread).toBe(0)
    expect(next.content.every((x) => x.read)).toBe(true)
  })
})

describe('queryFromParams', () => {
  const q = (s: string) => queryFromParams(new URLSearchParams(s))

  it('sem nada no endereço: todas, primeira página', () => {
    expect(q('')).toEqual({ unreadOnly: false, page: 0, size: PAGE_SIZE })
  })

  it('lê o filtro das não lidas e a página (no endereço começa em 1)', () => {
    expect(q('estado=nao-lidas&pagina=3')).toEqual({ unreadOnly: true, page: 2, size: PAGE_SIZE })
  })

  it('valores estranhos voltam ao início', () => {
    expect(q('estado=lixo&pagina=-2')).toEqual({ unreadOnly: false, page: 0, size: PAGE_SIZE })
    expect(q('pagina=abc').page).toBe(0)
    expect(q('pagina=1.5').page).toBe(0)
  })
})

describe('unreadLabel', () => {
  it('mostra o número e corta acima de 99', () => {
    expect(unreadLabel(7)).toBe('7')
    expect(unreadLabel(99)).toBe('99')
    expect(unreadLabel(120)).toBe('99+')
  })
})
