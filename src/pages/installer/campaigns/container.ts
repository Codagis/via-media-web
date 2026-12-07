import { useJobs } from '@/components/installer/area'
import { useParams } from 'react-router'

/** Estado e ações de Campaigns. */
export function useCampaigns({ done }: Pick<{ done: boolean }, 'done'>) {
  const { agency = '' } = useParams()
  const { jobs, isLoading } = useJobs(done)
  const mine = jobs.filter((j) => j.campaign.agencyOrgId === agency)
  return { agency, isLoading, mine }
}
