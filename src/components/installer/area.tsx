import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'

export const baseOf = (done: boolean) => (done ? '/installer/done' : '/installer')

export function useJobs(done: boolean) {
  const { data = [], isLoading } = useQuery({ queryKey: qk.installerJobs, queryFn: endpoints.installerJobs, refetchInterval: 15_000 })
  return { jobs: data.filter((j) => j.done === done), isLoading }
}

export const unique = <T,>(list: T[]) => [...new Set(list)]

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
