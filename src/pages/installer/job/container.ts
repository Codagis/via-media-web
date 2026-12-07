import { endpoints, qk } from '@/shared/api/endpoints'
import type { CapturePackage } from '@/shared/api/types'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'

export const CHECKLIST: [string, string, string][] = [
  ['clean', 'Superfície limpa e seca', 'Sem cera, pó ou humidade nas áreas de aplicação'],
  ['matches', 'Matrícula e veículo conferem', 'Iguais aos da reserva'],
  ['size', 'Vinil e medidas conferidos', 'Tipo de aplicação e tamanho da campanha'],
]

export type CameraStep = null | 'before' | 'after' | 'damage' | 'removal-before' | 'removal-after'

/** Estado e ações de JobDetail. */
export function useJobDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data = [], isLoading } = useQuery({ queryKey: qk.installerJobs, queryFn: endpoints.installerJobs })
  const [check, setCheck] = useState<Record<string, boolean>>({})
  const [damage, setDamage] = useState(false)
  const [camera, setCamera] = useState<CameraStep>(null)
  const [note, setNote] = useState('')
  const [removalBefore, setRemovalBefore] = useState<CapturePackage[] | null>(null)
  const job = data.find((j) => j.id === decodeURIComponent(id))
  const inv = [qk.installerJobs]
  const back = () => navigate(job ? `/installer/empresa/${job.campaign.agencyOrgId}/campanha/${job.campaign.id}` : '/installer')
  const before = useAction((p: CapturePackage[]) => endpoints.beforePhotos(job!.campaignVehicle.id, p), {
    success: 'Fotos antes da instalação guardadas',
    invalidate: inv,
    onSuccess: () => setCamera(null),
  })
  const complete = useAction((p: CapturePackage[]) => endpoints.completeInstall(job!.campaignVehicle.id, p, check), {
    success: 'Baixa dada: vinil instalado',
    invalidate: inv,
    onSuccess: back,
  })
  const addDamage = useAction((p: CapturePackage[]) => endpoints.addDamage(job!.campaignVehicle.id, p, note), {
    success: 'Dano registado',
    invalidate: inv,
    onSuccess: () => {
      setCamera(null)
      setNote('')
    },
  })
  const reject = useAction(() => endpoints.rejectDamage(job!.campaignVehicle.id), {
    success: 'Baixa dada: vinil não aplicado por dano',
    invalidate: inv,
    onSuccess: back,
  })
  const noShow = useAction(() => endpoints.noShow(job!.campaignVehicle.id), { success: 'Baixa dada: o carro não compareceu', invalidate: inv, onSuccess: back })
  const removal = useAction((after: CapturePackage[]) => endpoints.completeRemoval(job!.campaignVehicle.id, removalBefore ?? [], after), {
    success: 'Remoção concluída e registada',
    invalidate: inv,
    onSuccess: () => navigate('/installer'),
  })
  return {
    isLoading,
    check,
    setCheck,
    damage,
    setDamage,
    camera,
    setCamera,
    note,
    setNote,
    removalBefore,
    setRemovalBefore,
    job,
    before,
    complete,
    addDamage,
    reject,
    noShow,
    removal,
  }
}
