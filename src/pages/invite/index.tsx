import { ActivationEmailSent } from '@/components/auth/ActivationEmailSent'
import { DriverDataFields } from '@/components/common/DriverDataFields'
import { ApiError } from '@/shared/api/client'
import { IbanField } from '@/shared/ui/inputs'
import { Button, Card, Checkbox, Loading, Logo, Notice } from '@/shared/ui/kit'
import { Link } from 'react-router'
import { useInvitePage } from './container'
import './style.css'

export default function InvitePage() {
  const { invite, change, errors, setErrors, data, profile, setProfile, accept, done } = useInvitePage()
  return (
    <div className="grid min-h-screen place-items-center p-4 sm:p-6">
      <Card className="w-full max-w-xl p-6 sm:p-8">
        <Logo className="mb-6 h-9 w-auto" />
        {done && <ActivationEmailSent email={done.activationEmail} title="Conta criada: confirme o seu e-mail" />}
        {!done && invite.isLoading && <Loading />}
        {!done && invite.error && (
          <Notice tone="amber" title="Convite indisponível">
            {invite.error instanceof ApiError ? invite.error.message : 'Não foi possível abrir este convite.'}{' '}
            <Link to="/login" className="font-semibold underline">
              Ir para a entrada
            </Link>
          </Notice>
        )}
        {!done && invite.data && (
          <>
            <h1 className="text-xl font-bold">Cadastro de motorista</h1>
            <p className="mt-1 mb-5 text-sm text-muted">Convite de {invite.data.fleetName}: ao criar a conta, fica associado à frota como motorista.</p>
            <DriverDataFields value={profile} onChange={setProfile} errors={errors} />
            <div className="mt-4 space-y-3">
              <Checkbox
                checked={data.ownCar}
                onChange={(ownCar) => change({ ownCar })}
                label="Vou trabalhar com carro próprio"
                description="A frota paga-lhe um valor por mês. Indique o IBAN: quem o valida é a frota. O comprovativo bancário envia-se depois de entrar."
              />
              {data.ownCar && <IbanField label="IBAN" value={data.iban ?? ''} onChange={(iban) => change({ iban })} error={errors.iban} required />}
            </div>
            <Button
              block
              className="mt-5"
              loading={accept.isPending}
              onClick={() => accept.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
            >
              Criar conta
            </Button>
          </>
        )}
      </Card>
    </div>
  )
}
