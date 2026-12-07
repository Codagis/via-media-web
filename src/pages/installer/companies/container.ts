import { unique, useJobs } from '@/components/installer/area'

/** Estado e ações de Companies. */
export function useCompanies({ done }: Pick<{ done: boolean }, 'done'>) {
  const { jobs, isLoading } = useJobs(done)
  const agencies = unique(jobs.map((j) => j.campaign.agencyOrgId))
  return { jobs, isLoading, agencies }
}
