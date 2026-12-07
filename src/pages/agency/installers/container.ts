import { usePlan } from '@/components/agency/plan'
import { useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import { isValidNif } from '@/shared/lib/fields'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export type Show = 'ACTIVE' | 'INVITED'

export const EMPTY = { nif: '', companyName: '', name: '', email: '', phone: '' }

/** Estado e ações de InstallersPage. */
export function useInstallersPage() {
  const { has } = usePlan()
  const list = useQuery({ queryKey: qk.installers, queryFn: endpoints.installers })
  const [f, setF] = useState(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const found = useQuery({
    queryKey: [...qk.installers, 'lookup', f.nif],
    queryFn: () => endpoints.lookupInstaller(f.nif),
    enabled: isValidNif(f.nif),
    retry: false,
  })
  const add = useAction(() => endpoints.addInstaller(f), {
    success: (r) => (r.linked ? `${r.linked} passou a trabalhar consigo` : `Link de ativação enviado para ${r.invite?.email}`),
    invalidate: [qk.installers],
    onSuccess: () => {
      setF(EMPTY)
      setErrors({})
    },
  })
  const put = (k: keyof typeof EMPTY) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const existing = found.data
  const search = useSearch()
  const [show, setShow] = useState<Show | ''>('')
  const linked = (list.data?.linked ?? []).filter((o) => search.match(o.name, o.nif, ...o.users)).sort((a, b) => a.name.localeCompare(b.name))
  const invites = (list.data?.invites ?? []).filter((i) => search.match(i.companyName, i.nif, i.name, i.email))
  const any = !!list.data && list.data.linked.length + list.data.invites.length > 0
  const nothing = any && !(show !== 'INVITED' && linked.length) && !(show !== 'ACTIVE' && invites.length)
  return { has, list, f, errors, setErrors, add, put, existing, search, show, setShow, linked, invites, any, nothing }
}
