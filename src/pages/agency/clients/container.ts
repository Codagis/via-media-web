import { ApiError, DEFAULT_PAGE_SIZE } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountApproval, Client, ClientInput, ClientQuery } from '@/shared/api/types'
import { isEmail, isPostalCode, nifProblem, onlyDigits, phoneParts, phoneProblem } from '@/shared/lib/fields'
import type { Tone } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { z } from 'zod'

export const APPROVAL: Record<AccountApproval, [string, Tone]> = {
  APPROVED: ['Validada', 'green'],
  PENDING: ['À espera da Via Media', 'amber'],
  REJECTED: ['Recusada', 'red'],
}

const APPROVALS = Object.keys(APPROVAL) as AccountApproval[]

/** A pesquisa vai até 100 caracteres, como na API. */
export const SEARCH_MAX = 100

const SEARCH_DELAY_MS = 350

const EMPTY: ClientInput = { name: '', nif: '', email: '', address: '', postalCode: '', district: '', municipality: '', managerName: '', managerPhone: '' }

/** O pedido da lista: o estado e a página vêm do endereço (a página 1 não aparece); a pesquisa não, por poder ter um NIF ou e-mail. */
export function clientQueryFrom(params: URLSearchParams, text = ''): ClientQuery {
  const approval = APPROVALS.find((a) => a === params.get('estado'))
  const page = Number(params.get('pagina'))
  const q = text.trim()
  return {
    ...(q ? { q } : {}),
    ...(approval ? { approval } : {}),
    page: Number.isInteger(page) && page > 1 ? page - 1 : 0,
    size: DEFAULT_PAGE_SIZE,
  }
}

/** As regras da API. Na correção, o NIF e o e-mail não mudam, por isso não se voltam a conferir. */
export const clientSchema = (editing: boolean) =>
  z
    .object({
      name: z.string().trim().min(1, 'Indique o nome da marca.').max(200, 'O nome tem no máximo 200 caracteres.'),
      nif: z.string(),
      email: z.string().trim().max(254, 'E-mail demasiado longo.'),
      address: z.string().trim().max(300, 'A morada tem no máximo 300 caracteres.'),
      postalCode: z.string().refine((v) => !v || isPostalCode(v), 'Use o formato 1234-567.'),
      district: z.string(),
      municipality: z.string(),
      managerName: z.string().trim().max(150, 'O nome tem no máximo 150 caracteres.'),
      // Só o indicativo escolhido, sem número, é o mesmo que não indicar telefone.
      managerPhone: z.string().transform((v) => (phoneParts(v).national ? v : '')),
    })
    .superRefine((f, ctx) => {
      const issue = (path: keyof ClientInput, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })
      if (!editing) {
        const nif = onlyDigits(f.nif) ? nifProblem(f.nif) : 'Indique o NIF.'
        if (nif) issue('nif', nif)
        if (!f.email) issue('email', 'Indique o e-mail.')
        else if (!isEmail(f.email)) issue('email', 'E-mail inválido.')
      }
      if (f.managerPhone && phoneProblem(f.managerPhone)) issue('managerPhone', phoneProblem(f.managerPhone))
      const address = [f.address, f.postalCode, f.district, f.municipality]
      if (address.some(Boolean) && !address.every(Boolean)) issue('address', 'Indique a morada completa: rua, código postal, distrito e concelho.')
    })

export const formOf = (c: Client): ClientInput => ({
  name: c.name,
  nif: c.nif,
  email: c.email,
  address: c.address ?? '',
  postalCode: c.postalCode ?? '',
  district: c.district ?? '',
  municipality: c.municipality ?? '',
  managerName: c.managerName ?? '',
  managerPhone: c.managerPhone ?? '',
})

/** Estado e ações de ClientsPage. */
export function useClientsPage() {
  const [params, setParams] = useSearchParams()
  const [q, setText] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), SEARCH_DELAY_MS)
    return () => clearTimeout(t)
  }, [q])
  const query = clientQueryFrom(params, term)
  const list = useQuery({ queryKey: qk.clientList(query), queryFn: () => endpoints.clients(query), placeholderData: keepPreviousData })
  const [edit, setEdit] = useState<{ id: string | null; form: ClientInput } | null>(null)
  // Mudar a pesquisa ou o estado volta à primeira página.
  const go = (next: { approval?: AccountApproval | ''; page?: number }) =>
    setParams(
      () => {
        const p = new URLSearchParams(window.location.search)
        if (next.approval) p.set('estado', next.approval)
        else if (next.approval === '') p.delete('estado')
        if (next.page) p.set('pagina', String(next.page + 1))
        else p.delete('pagina')
        return p
      },
      { replace: true },
    )
  const setQ = (v: string) => {
    setText(v.slice(0, SEARCH_MAX))
    if (query.page) go({})
  }
  return {
    list,
    rows: list.data?.content ?? [],
    filtered: !!query.q || !!query.approval || !!query.page,
    q,
    setQ,
    approval: query.approval ?? ('' as const),
    setApproval: (approval: AccountApproval | '') => go({ approval }),
    setPage: (page: number) => go({ page }),
    clear: () => {
      setText('')
      setTerm('')
      go({ approval: '' })
    },
    edit,
    setEdit,
    open: (c?: Client) => setEdit(c ? { id: c.id, form: formOf(c) } : { id: null, form: EMPTY }),
  }
}

/** Estado e ações de ClientModal. */
export function useClientModal({ id, initial, onClose }: { id: string | null; initial: ClientInput; onClose: () => void }) {
  const form = useForm<ClientInput>({ resolver: zodResolver(clientSchema(!!id)), defaultValues: initial })
  const save = useAction((f: ClientInput) => (id ? endpoints.updateClient(id, f) : endpoints.createClient(f)), {
    success: id ? 'Cliente atualizado' : 'Cliente registado: a marca recebe o convite por e-mail e a Via Media valida a conta',
    invalidate: [qk.clients],
    onSuccess: onClose,
  })
  const submit = form.handleSubmit((f) =>
    save.mutate(f, {
      onError: (e) => {
        if (!(e instanceof ApiError)) return
        for (const [field, message] of Object.entries(e.fieldErrors)) if (field in initial) form.setError(field as keyof ClientInput, { message })
      },
    }),
  )
  return { form, errors: form.formState.errors, save, submit }
}
