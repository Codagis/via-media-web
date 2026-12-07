import { useSearch } from '@/components/common/listTools'
import { endpoints } from '@/shared/api/endpoints'
import type { AccountApproval, Client, ClientInput } from '@/shared/api/types'
import { formatIban } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const APPROVAL: Record<AccountApproval, string> = { APPROVED: 'Validada', PENDING: 'À espera da Via Media', REJECTED: 'Recusada' }

export const CLIENTS_QK = ['agency-clients'] as const

export const EMPTY: ClientInput = {
  name: '',
  nif: '',
  email: '',
  address: '',
  postalCode: '',
  district: '',
  municipality: '',
  iban: '',
  managerName: '',
  managerPhone: '',
  logoUrl: null,
}

/** Estado e ações de ClientsPage. */
export function useClientsPage() {
  const { data = [], isLoading } = useQuery({ queryKey: CLIENTS_QK, queryFn: endpoints.clients })
  const [edit, setEdit] = useState<{ id: string | null; form: ClientInput } | null>(null)
  const search = useSearch()
  const [approval, setApproval] = useState<AccountApproval | ''>('')
  const found = data.filter((c) => search.match(c.name, c.nif, c.managerName, c.email, c.municipality))
  const list = found.filter((c) => !approval || c.approval === approval).sort((a, b) => a.name.localeCompare(b.name))
  const open = (c?: Client) =>
    setEdit(
      c
        ? {
            id: c.id,
            form: {
              name: c.name,
              nif: c.nif,
              email: c.email,
              address: c.address,
              postalCode: c.postalCode ?? '',
              district: c.district ?? '',
              municipality: c.municipality ?? '',
              iban: c.iban ? formatIban(c.iban) : '',
              managerName: c.managerName,
              managerPhone: c.managerPhone,
              logoUrl: c.logoUrl ?? null,
            },
          }
        : { id: null, form: EMPTY },
    )
  return { data, isLoading, edit, setEdit, search, approval, setApproval, found, list, open }
}

/** Estado e ações de ClientModal. */
export function useClientModal({ id, initial, onClose }: Pick<{ id: string | null; initial: ClientInput; onClose: () => void }, 'id' | 'initial' | 'onClose'>) {
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => (id ? endpoints.updateClient(id, f) : endpoints.createClient(f)), {
    success: id ? 'Cliente atualizado' : 'Cliente criado: a Via Media valida a conta e o acesso segue por e-mail',
    invalidate: [CLIENTS_QK],
    onSuccess: onClose,
  })
  const put = (k: keyof ClientInput) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const bind = (k: 'name' | 'email' | 'address' | 'managerName') => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => put(k)(e.target.value),
  })
  return { f, setF, errors, setErrors, save, put, bind }
}
