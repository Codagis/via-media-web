import type { CurrentUser } from '@/shared/api/types'
import { ORG_TYPE } from '@/shared/lib/format'
import { PhoneField } from '@/shared/ui/inputs'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Empty,
  ErrorBox,
  Field,
  Input,
  KeyValues,
  Loading,
  Notice,
  PageHeader,
  StatusBadge,
} from '@/shared/ui/kit'
import { Bell, Download, KeyRound, Lock, LogOut, Mail, Pencil, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import {
  accessLevels,
  canCloseAccount,
  canSwitchOffMfa,
  isMfaMandatory,
  MFA_STATE,
  mfaState,
  NAME_MAX,
  phoneLabel,
  useContactCard,
  usePreferencesCard,
  usePrivacyCard,
  useProfilePage,
  useSecurityCard,
} from './container'
import './style.css'

/** O meu perfil e segurança (T-01.01): os dados, o segundo fator, as sessões, as notificações e a privacidade. */
export default function ProfilePage() {
  const { me } = useProfilePage()
  if (me.isLoading) return <Loading />
  if (!me.data) return <ErrorBox error={me.error} />
  return (
    <div className="profile-page">
      <PageHeader title="O meu perfil" subtitle="Os seus dados, a segurança e a privacidade da conta." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ContactCard me={me.data} />
        <SecurityCard me={me.data} />
        <PreferencesCard />
        <PrivacyCard me={me.data} />
      </div>
    </div>
  )
}

function ContactCard({ me }: { me: CurrentUser }) {
  const { editing, setEditing, form, errors, put, edit, submit, save, changeEmail } = useContactCard(me)
  return (
    <Card>
      <CardHeader
        icon={<UserRound className="size-4" />}
        title="Dados"
        actions={
          !editing && (
            <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={edit}>
              Editar
            </Button>
          )
        }
      />
      <CardBody className="space-y-4">
        {editing ? (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <Field label="Nome" error={errors.name} required>
              <Input value={form.name} maxLength={NAME_MAX} autoComplete="name" aria-invalid={!!errors.name} onChange={(e) => put('name')(e.target.value)} />
            </Field>
            <PhoneField label="Telefone" value={form.phone} onChange={put('phone')} error={errors.phone} required />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={save.isPending}>
                Guardar
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <KeyValues
            items={[
              ['Nome', me.name],
              ['Telefone', phoneLabel(me.phone) ?? 'Sem telefone'],
              ['Conta', `${me.orgName} · ${ORG_TYPE[me.orgType]}`],
              ['Níveis de acesso', accessLevels(me)],
            ]}
          />
        )}
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-muted">E-mail</div>
            <div className="text-sm break-all text-navy">{me.email}</div>
          </div>
          <Button size="sm" variant="secondary" icon={<Mail className="size-3.5" />} onClick={changeEmail}>
            Mudar o e-mail
          </Button>
        </div>
        <p className="text-[12px] text-muted">O novo e-mail só passa a valer depois de o confirmar no link que lhe enviamos. O NIF e o IBAN não mudam aqui.</p>
      </CardBody>
    </Card>
  )
}

function SecurityCard({ me }: { me: CurrentUser }) {
  const { mfa, change, revoke, switchOn, switchOff, revokeAll } = useSecurityCard()
  return (
    <Card>
      <CardHeader icon={<ShieldCheck className="size-4" />} title="Segurança" />
      <CardBody className="space-y-5">
        {mfa.isLoading && <Loading label="A carregar o segundo fator…" />}
        {mfa.isError && <ErrorBox error={mfa.error} />}
        {mfa.data && (
          <section className="space-y-3" aria-labelledby="profile-mfa">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 id="profile-mfa" className="flex items-center gap-2 text-sm font-semibold text-navy">
                  <KeyRound className="size-4 text-electric" /> Segundo fator
                  <StatusBadge map={MFA_STATE} value={mfaState(mfa.data)} />
                </h4>
                <p className="mt-1 text-[13px] text-muted">Além da palavra-passe, o login pede o código de 6 dígitos da aplicação autenticadora.</p>
              </div>
              {isMfaMandatory(me) ? (
                <Badge tone="blue">Obrigatório para a equipa da Via Media</Badge>
              ) : canSwitchOffMfa(me, mfa.data) ? (
                <Button size="sm" variant="danger" loading={change.isPending} onClick={switchOff}>
                  Desligar
                </Button>
              ) : (
                <Button size="sm" loading={change.isPending} onClick={switchOn}>
                  Ligar
                </Button>
              )}
            </div>
            {mfaState(mfa.data) === 'SETUP' && (
              <Notice tone="amber" title="Falta configurar a aplicação autenticadora">
                No próximo login, a Via Media mostra o código QR para ler com a aplicação.
              </Notice>
            )}
          </section>
        )}
        <section className="flex flex-wrap items-start justify-between gap-3 border-t border-line pt-4" aria-labelledby="profile-sessions">
          <div className="min-w-0">
            <h4 id="profile-sessions" className="text-sm font-semibold text-navy">
              Sessões
            </h4>
            <p className="mt-1 text-[13px] text-muted">Sai da Via Media em todos os aparelhos, incluindo este.</p>
          </div>
          <Button size="sm" variant="secondary" icon={<LogOut className="size-3.5" />} loading={revoke.isPending} onClick={revokeAll}>
            Terminar todas as sessões
          </Button>
        </section>
      </CardBody>
    </Card>
  )
}

function PreferencesCard() {
  const { prefs, change } = usePreferencesCard()
  return (
    <Card>
      <CardHeader icon={<Bell className="size-4" />} title="Notificações" subtitle="Os avisos de novas campanhas e de marketing podem ser desligados." />
      <CardBody className="space-y-2">
        {prefs.isLoading && <Loading label="A carregar as preferências…" />}
        {prefs.isError && <ErrorBox error={prefs.error} />}
        {prefs.data?.length === 0 && <Empty title="Sem tipos de aviso">Não há notificações para configurar.</Empty>}
        {prefs.data?.map((p) =>
          p.optional ? (
            <Checkbox
              key={p.code}
              checked={p.enabled}
              label={p.label}
              description={p.description}
              onChange={(enabled) => change.mutate({ topic: p.code, enabled })}
            />
          ) : (
            <div key={p.code} className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-surface p-3">
              <span>
                <span className="block text-sm font-semibold text-navy">{p.label}</span>
                <span className="mt-0.5 block text-[12px] text-muted">{p.description}</span>
              </span>
              <Badge>Sempre ligado</Badge>
            </div>
          ),
        )}
      </CardBody>
    </Card>
  )
}

function PrivacyCard({ me }: { me: CurrentUser }) {
  const { exportData, close, requestClose } = usePrivacyCard()
  return (
    <Card>
      <CardHeader icon={<Lock className="size-4" />} title="Privacidade" />
      <CardBody className="space-y-5">
        <section className="flex flex-wrap items-start justify-between gap-3" aria-labelledby="profile-export">
          <div className="min-w-0">
            <h4 id="profile-export" className="text-sm font-semibold text-navy">
              Exportar os meus dados
            </h4>
            <p className="mt-1 text-[13px] text-muted">Um ficheiro com o perfil, os veículos, as campanhas, os pagamentos e os consentimentos.</p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Download className="size-3.5" />}
            loading={exportData.isPending}
            onClick={() => exportData.mutate(undefined)}
          >
            Exportar
          </Button>
        </section>
        <section className="space-y-3 border-t border-line pt-4" aria-labelledby="profile-close">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 id="profile-close" className="text-sm font-semibold text-navy">
                Encerrar a conta
              </h4>
              <p className="mt-1 text-[13px] text-muted">
                {canCloseAccount(me)
                  ? 'Só é possível sem campanhas em curso nem pagamentos pendentes. Os dados pessoais são apagados; os fiscais ficam 10 anos.'
                  : 'A conta da equipa da Via Media é encerrada pela administração.'}
              </p>
            </div>
            {canCloseAccount(me) && (
              <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} loading={close.isPending} onClick={requestClose}>
                Encerrar a conta
              </Button>
            )}
          </div>
          {close.isError && <ErrorBox error={close.error} />}
        </section>
      </CardBody>
    </Card>
  )
}
