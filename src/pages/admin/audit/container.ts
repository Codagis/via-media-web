import { useDateFilter, useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

/** Estado e ações de Audit. */
export function useAudit() {
  const { data = [], isLoading, refetch } = useQuery({ queryKey: [...qk.admin, 'audit'], queryFn: endpoints.audit })
  const verify = useAction(() => endpoints.verifyAudit(), {
    success: (r) => (r.ok ? `Cadeia íntegra: ${r.checked} registos verificados` : `Cadeia quebrada no registo #${r.brokenAt}`),
  })
  const search = useSearch()
  const [area, setArea] = useState('')
  const when = useDateFilter()
  const areaOf = (action: string) => action.split('.')[0]
  const found = data.filter((e) => search.match(e.actor, e.action, e.resource, e.after ? JSON.stringify(e.after) : null) && when.match(e.at))
  const list = found.filter((e) => !area || areaOf(e.action) === area)
  const areas = [...new Set(data.map((e) => areaOf(e.action)))].sort()
  return { data, isLoading, refetch, verify, search, area, setArea, when, areaOf, found, list, areas }
}
