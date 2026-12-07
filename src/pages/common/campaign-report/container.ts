import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'

/** Estado e ações de ReportPage. */
export function useReportPage() {
  const { id = '' } = useParams()
  const { data: r, isLoading, error } = useQuery({ queryKey: qk.report(id), queryFn: () => endpoints.report(id) })
  return { id, r, isLoading, error }
}
