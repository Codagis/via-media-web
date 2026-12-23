import { usePlan } from '@/components/agency/plan'
import { useParamState, useSearch } from '@/components/common/listTools'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AgencyInstaller, InstallerInput, InstallerInvite } from '@/shared/api/types'
import { isEmail, isValidNif, nifProblem, onlyDigits, phoneParts, phoneProblem } from '@/shared/lib/fields'
import { toast, useAction } from '@/shared/ui/feedback'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

export type Show = 'ativos' | 'por-ativar'

/** As regras da API para convidar um instalador que ainda não tem conta. */
export const inviteSchema = z.object({
  nif: z.string().superRefine((v, ctx) => {
    const message = onlyDigits(v) ? nifProblem(v) : 'Indique o NIF.'
    if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message })
  }),
  companyName: z.string().trim().min(1, 'Indique o nome da empresa instaladora.').max(200, 'O nome da empresa tem no máximo 200 caracteres.'),
  name: z.string().trim().min(1, 'Indique o nome da pessoa a convidar.').max(150, 'O nome tem no máximo 150 caracteres.'),
  email: z.string().trim().max(254, 'E-mail demasiado longo.').refine(isEmail, 'Indique um e-mail válido.'),
  phone: z.string().superRefine((v, ctx) => {
    const message = phoneParts(v).national ? phoneProblem(v) : 'Indique o telefone.'
    if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message })
  }),
})

export type InviteForm = z.infer<typeof inviteSchema>

const EMPTY: InviteForm = { nif: '', companyName: '', name: '', email: '', phone: '' }

/** O convite acabado de criar, com o link completo: a API só o dá nesta altura. */
export interface CreatedInvite {
  invite: InstallerInvite
  link: string
}

/** Estado e ações de InstallersPage. */
export function useInstallersPage() {
  const { has } = usePlan()
  const list = useQuery({ queryKey: qk.installers, queryFn: endpoints.installers })
  const search = useSearch()
  const [param, setShow] = useParamState<Show>('estado')
  const show: Show | '' = param === 'ativos' || param === 'por-ativar' ? param : ''
  const linked = (list.data?.linked ?? []).filter((o) => search.match(o.name, o.nif, o.email, ...o.users)).sort((a, b) => a.name.localeCompare(b.name))
  const invites = (list.data?.invites ?? []).filter((i) => search.match(i.companyName, i.nif, i.name, i.email))
  const [removing, setRemoving] = useState<AgencyInstaller | null>(null)
  const remove = useAction((o: AgencyInstaller) => endpoints.removeInstaller(o.id), {
    success: 'Ligação removida',
    invalidate: [qk.installers],
    onSuccess: () => setRemoving(null),
  })
  return {
    has,
    list,
    search,
    show,
    setShow,
    linked,
    invites,
    any: !!list.data && list.data.linked.length + list.data.invites.length > 0,
    shown: (show !== 'por-ativar' ? linked.length : 0) + (show !== 'ativos' ? invites.length : 0),
    clear: () => {
      search.setQ('')
      setShow('')
    },
    removing,
    setRemoving,
    remove,
  }
}

/** Estado e ações de AddInstaller: procura pelo NIF; quem já tem conta é só ligado, os outros recebem um convite. */
export function useAddInstaller() {
  const form = useForm<InviteForm>({ resolver: zodResolver(inviteSchema), defaultValues: EMPTY })
  const [created, setCreated] = useState<CreatedInvite | null>(null)
  const nif = onlyDigits(useWatch({ control: form.control, name: 'nif' }))
  const found = useQuery({
    queryKey: [...qk.installers, 'lookup', nif],
    queryFn: () => endpoints.lookupInstaller(nif),
    enabled: isValidNif(nif),
    retry: false,
  })
  const add = useAction((body: InstallerInput) => endpoints.addInstaller(body), {
    success: (r) => (r.linked ? `${r.linked.name} passou a trabalhar consigo` : 'Convite criado: copie o link e envie-o ao instalador'),
    invalidate: [qk.installers],
    onSuccess: (r) => {
      form.reset(EMPTY)
      if (r.invite && r.activationPath) setCreated({ invite: r.invite, link: window.location.origin + r.activationPath })
    },
  })
  /** Trava já no primeiro envio: `isPending` só muda no render seguinte e um duplo clique criava dois pedidos. */
  const sending = useRef(false)
  const send = (body: InstallerInput) => {
    if (sending.current) return
    sending.current = true
    add.mutate(body, {
      onSettled: () => {
        sending.current = false
      },
      onError: (e) => {
        if (!(e instanceof ApiError)) return
        for (const [field, message] of Object.entries(e.fieldErrors)) if (field in EMPTY) form.setError(field as keyof InviteForm, { message })
      },
    })
  }
  const existing = found.data ?? null
  const invite = form.handleSubmit((f) => send(f))
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (add.isPending || found.isFetching) return
    if (!existing) return void invite(e)
    if (!existing.linked) send({ nif })
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created!.link)
      toast.success('Link copiado')
    } catch {
      toast.error('Não foi possível copiar: selecione o link e copie-o à mão')
    }
  }
  return {
    form,
    errors: form.formState.errors,
    existing,
    searching: found.isFetching,
    lookupError: found.error,
    add,
    submit,
    created,
    closeCreated: () => setCreated(null),
    copy,
  }
}
