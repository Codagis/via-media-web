import { ActivationEmailSent } from '@/components/auth/ActivationEmailSent'
import { ApiError } from '@/shared/api/client'
import { ACCOUNT_KIND, ROLE } from '@/shared/lib/format'
import { DistrictMunicipalityFields, PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import { Button, Card, Field, Input, Loading, Logo, Notice } from '@/shared/ui/kit'
import { Link } from 'react-router'
import { useActivatePage } from './container'
import './style.css'

export default function ActivatePage() {
  const { invite, errors, setErrors, i, data, put, set, place, activate, done } = useActivatePage()
  return (
    <div className="grid min-h-screen place-items-center p-4 sm:p-6">
      <Card className="w-full max-w-xl p-6 sm:p-8">
        <Logo className="mb-6 h-9 w-auto" />
        {done && (
          <ActivationEmailSent email={done.activationEmail} title="Conta ativada: confirme o seu e-mail">
            {i && i.kind !== 'TEAM' && i.kind !== 'INSTALLER' && (
              <Notice tone="blue" className="mt-4">
                A conta já está aprovada. Depois de entrar, envie o IBAN e os documentos da empresa.
              </Notice>
            )}
          </ActivationEmailSent>
        )}
        {!done && invite.isLoading && <Loading />}
        {!done && invite.error && (
          <Notice tone="amber" title="Link indisponível">
            {invite.error instanceof ApiError ? invite.error.message : 'Não foi possível abrir este link.'}{' '}
            <Link to="/login" className="font-semibold underline">
              Ir para a entrada
            </Link>
          </Notice>
        )}
        {!done && i && (
          <>
            <h1 className="text-xl font-bold">{i.kind === 'TEAM' ? 'Ativar a conta na Via Media' : `Ativar a conta de ${i.companyName}`}</h1>
            <p className="mt-1 mb-5 text-sm text-muted">
              {i.kind === 'TEAM'
                ? `A Via Media criou a sua conta na equipa, com acesso a: ${i.roles.map((r) => ROLE[r]).join(', ')}.`
                : i.kind === 'INSTALLER'
                  ? `${ACCOUNT_KIND[i.kind]}, cadastrada por ${i.invitedBy ?? 'uma empresa de publicidade'} para instalar e remover o vinil nas campanhas dela. Não precisa de validação da Via Media nem de IBAN: depois de ativar, já vê as campanhas, as matrículas e os horários.`
                  : `${ACCOUNT_KIND[i.kind]}. A Via Media criou esta conta, por isso já pode operar. Depois de entrar, envie o IBAN e os documentos da empresa.`}
            </p>
            <div className="space-y-3">
              <Field label="E-mail de acesso" hint="É o e-mail para onde seguiu o link.">
                <p className="rounded-[10px] bg-surface px-3 py-2.5 text-sm text-graphite">{i.email}</p>
              </Field>
              <Field label="Nome" error={errors.name} required>
                <Input value={data.name} onChange={set('name')} />
              </Field>
              <PhoneField label="Telefone" value={data.phone} onChange={put('phone')} error={errors.phone} required />
              {i.kind !== 'TEAM' && (
                <>
                  <Field label="E-mail geral da empresa" error={errors.companyEmail} required>
                    <Input type="email" value={data.companyEmail} onChange={set('companyEmail')} placeholder="geral@empresa.pt" />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
                    <Field label="Morada da empresa" error={errors.address} required>
                      <Input value={data.address} onChange={set('address')} />
                    </Field>
                    <PostalCodeField label="Código postal" value={data.postalCode} onChange={put('postalCode')} error={errors.postalCode} required />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <DistrictMunicipalityFields district={data.district} municipality={data.municipality} onChange={place} errors={errors} required />
                  </div>
                </>
              )}
            </div>
            <Button
              block
              className="mt-5"
              loading={activate.isPending}
              onClick={() => activate.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
            >
              Ativar conta
            </Button>
          </>
        )}
      </Card>
    </div>
  )
}
