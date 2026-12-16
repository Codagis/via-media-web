import type { Notification } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { inboxOf, pageProblems } from './notifications'

const n = (id: string, at: string, read = false): Notification => ({ id, at, title: id, body: 'Texto', link: null, read })

const all = [n('n1', '2026-12-10T18:00:00Z', true), n('n2', '2026-12-10T20:00:00Z'), n('n3', '2026-12-10T19:00:00Z'), n('n4', '2026-12-10T21:00:00Z', true)]

/** T-01.02 · critério 1: uma notificação nova aparece no topo e sobe o contador. */
describe('inboxOf', () => {
  it('mais recentes primeiro, com o total de não lidas', () => {
    const inbox = inboxOf(all, false, 0, 20)
    expect(inbox.content.map((x) => x.id)).toEqual(['n4', 'n2', 'n3', 'n1'])
    expect(inbox).toMatchObject({ unread: 2, page: 0, size: 20, totalElements: 4, totalPages: 1 })
  })

  it('a nova fica no topo e o contador sobe', () => {
    const inbox = inboxOf([...all, n('n5', '2026-12-10T22:00:00Z')], false, 0, 20)
    expect(inbox.content[0].id).toBe('n5')
    expect(inbox.unread).toBe(3)
  })

  it('só as não lidas: o unread continua a ser o do sino', () => {
    const inbox = inboxOf(all, true, 0, 20)
    expect(inbox.content.map((x) => x.id)).toEqual(['n2', 'n3'])
    expect(inbox).toMatchObject({ unread: 2, totalElements: 2 })
  })

  it('corta na página pedida', () => {
    const inbox = inboxOf(all, false, 1, 3)
    expect(inbox.content.map((x) => x.id)).toEqual(['n1'])
    expect(inbox).toMatchObject({ totalElements: 4, totalPages: 2 })
  })

  it('sem notificações: lista vazia, nunca nula', () => {
    expect(inboxOf([], false, 0, 20)).toEqual({ unread: 0, content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 })
  })
})

describe('pageProblems', () => {
  it('aceita a página e o tamanho dentro dos limites', () => {
    expect(pageProblems(0, 1)).toEqual({})
    expect(pageProblems(3, 100)).toEqual({})
  })

  it('recusa com as mensagens da API', () => {
    expect(pageProblems(-1, 0)).toEqual({ page: 'A página não pode ser negativa.', size: 'Peça pelo menos uma notificação por página.' })
    expect(pageProblems(0, 101)).toEqual({ size: 'Peça no máximo 100 notificações por página.' })
  })
})
