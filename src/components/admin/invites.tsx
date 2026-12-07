import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountInviteInput, AccountInviteKind, Role } from '@/shared/api/types'
import { ACCOUNT_KIND, ROLE, TEAM_ACCESS } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { ComboBox, NifField, PhoneField } from '@/shared/ui/inputs'
import { Button, Checkbox, Field, Input, Modal, Notice } from '@/shared/ui/kit'
import { Mail } from 'lucide-react'
import { useState } from 'react'

export const INVITES = [...qk.admin, 'account-invites']

export const EMPTY: AccountInviteInput = { kind: 'TEAM', roles: [], companyName: '', nif: '', name: '', email: '', phone: '' }

export function NewAccountModal({
  open,
  onClose,
  kind,
}: {
  open: boolean
  onClose: () => void
  /** Tipo fixo (por exemplo, só equipa): esconde a escolha. */ kind?: AccountInviteKind
}) {
  // Em Utilizadores criam-se só contas de clientes e parceiros; a equipa convida-se em Equipa.
  const start = { ...EMPTY, kind: kind ?? 'AGENCY' }
  const [f, setF] = useState<AccountInviteInput>(start)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const team = f.kind === 'TEAM'
  const close = () => {
    setF(start)
    setErrors({})
    onClose()
  }
  const create = useAction(() => endpoints.createAccountInvite(f), {
    success: (i) => `Link de ativação enviado para ${i.email}`,
    invalidate: [INVITES],
    onSuccess: close,
  })
  // O aviso de um campo some assim que ele é corrigido.
  const clear = (k: string) => setErrors(({ [k]: _, ...rest }) => rest)
  const put = (k: 'companyName' | 'nif' | 'name' | 'email' | 'phone') => (v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    clear(k)
  }
  const set = (k: 'companyName' | 'name' | 'email') => (e: React.ChangeEvent<HTMLInputElement>) => put(k)(e.target.value)
  const toggle = (r: Role, on: boolean) => {
    setF((x) => ({ ...x, roles: on ? [...x.roles, r] : x.roles.filter((y) => y !== r) }))
    clear('roles')
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={kind === 'TEAM' ? 'Convidar pessoa da equipa' : 'Novo utilizador'}
      subtitle="A pessoa recebe um link por e-mail, válido 7 dias, para definir a senha e completar os dados."
      footer={
        <Button
          icon={<Mail className="size-4" />}
          loading={create.isPending}
          onClick={() => create.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
        >
          Criar e enviar link
        </Button>
      }
    >
      <div className="space-y-3">
        {!kind && (
          <Field label="Tipo de conta" error={errors.kind}>
            {/* O instalador é cadastrado pela empresa de publicidade ou pela marca com quem trabalha. */}
            <ComboBox
              allowEmpty={false}
              value={f.kind}
              onChange={(kind) => setF((x) => ({ ...x, kind: kind as AccountInviteKind }))}
              options={(Object.keys(ACCOUNT_KIND) as AccountInviteKind[])
                .filter((k) => k !== 'INSTALLER' && k !== 'TEAM')
                .map((k) => ({ value: k, label: ACCOUNT_KIND[k] }))}
            />
          </Field>
        )}
        {!team && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome da empresa" error={errors.companyName} required>
              <Input value={f.companyName} onChange={set('companyName')} />
            </Field>
            <NifField label="NIF da empresa" value={f.nif} onChange={put('nif')} error={errors.nif} required />
          </div>
        )}
        <p className="pt-1 text-[12px] font-semibold tracking-wide text-muted uppercase">{team ? 'Pessoa' : 'Responsável'}</p>
        <Field label="Nome" error={errors.name} required>
          <Input value={f.name} onChange={set('name')} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="E-mail" error={errors.email} hint="Recebe o link de ativação." required>
            <Input type="email" value={f.email} onChange={set('email')} placeholder={team ? 'nome@viamedia.pt' : 'responsavel@empresa.pt'} />
          </Field>
          <PhoneField label="Telefone" value={f.phone} onChange={put('phone')} error={errors.phone} required />
        </div>
        {team ? (
          <Field label="Acessos" error={errors.roles} required>
            <div className="space-y-2">
              {TEAM_ACCESS.map(([r, description]) => (
                <Checkbox key={r} checked={f.roles.includes(r)} onChange={(on) => toggle(r, on)} label={ROLE[r]} description={description} />
              ))}
            </div>
          </Field>
        ) : (
          <Notice tone="blue">
            {f.kind === 'DIRECT_BRAND' ? 'Entra como empresa de publicidade e lança as próprias campanhas. ' : ''}A conta nasce aprovada, porque foi criada pela
            Via Media. O IBAN e os documentos que a empresa enviar continuam a passar pela validação.
          </Notice>
        )}
      </div>
    </Modal>
  )
}
