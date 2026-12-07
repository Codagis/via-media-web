import { DriverDataFields } from '@/components/common/DriverDataFields'
import { ApiError } from '@/shared/api/client'
import { IbanField } from '@/shared/ui/inputs'
import { Button, Card, Checkbox, FileField, Loading, Logo, Notice } from '@/shared/ui/kit'
import { Link } from 'react-router'
import { useInvitePage } from './container'
import './style.css'

export default function InvitePage() {
  const { invite, setTyped, errors, setErrors, data, accept } = useInvitePage()
  return (
    <div className="grid min-h-screen place-items-center p-4 sm:p-6">
      <Card className="w-full max-w-xl p-6 sm:p-8">
        <Logo className="mb-6 h-9 w-auto" />
        {invite.isLoading && <Loading />}
        {invite.error && (
          <Notice tone="amber" title="Convite indisponível">
            {invite.error instanceof ApiError ? invite.error.message : 'Não foi possível abrir este convite.'}{' '}
            <Link to="/login" className="font-semibold underline">
              Ir para a entrada
            </Link>
          </Notice>
        )}
        {invite.data && (
          <>
            <h1 className="text-xl font-bold">Cadastro de motorista</h1>
            <p className="mt-1 mb-5 text-sm text-muted">Convite de {invite.data.fleetName}: ao criar a conta, fica associado à frota como motorista.</p>
            <DriverDataFields value={data} onChange={(p) => setTyped({ ...data, ...p })} errors={errors} />
            <div className="mt-4 space-y-3">
              <Checkbox
                checked={data.ownCar}
                onChange={(ownCar) => setTyped({ ...data, ownCar })}
                label="Vou trabalhar com carro próprio"
                description="A frota paga-lhe um valor por mês. Indique o IBAN e o comprovativo bancário: quem os valida é a frota."
              />
              {data.ownCar && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <IbanField label="IBAN" value={data.iban} onChange={(iban) => setTyped({ ...data, iban })} error={errors.iban} required />
                  <FileField
                    label="Comprovativo bancário"
                    value={data.ibanProofName}
                    onChange={(ibanProofName) => setTyped({ ...data, ibanProofName })}
                    error={errors.ibanProofName}
                    required
                  />
                </div>
              )}
            </div>
            <Button
              block
              className="mt-5"
              loading={accept.isPending}
              onClick={() => accept.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
            >
              Criar conta e entrar
            </Button>
          </>
        )}
      </Card>
    </div>
  )
}
