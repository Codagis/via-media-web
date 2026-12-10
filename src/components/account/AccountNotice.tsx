import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountRequirement, CurrentUser } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { canResubmit, registrationSteps, requirementKey, requirementLabel, sendPath, showsAccountNotice } from '@/shared/lib/accountStatus'
import { useAction } from '@/shared/ui/feedback'
import { Button, Notice } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router'

/**
 * O que falta enviar, com o motivo quando o último envio foi recusado. O que o motorista independente envia no painel
 * «Complete o seu registo» da página inicial não se repete aqui: fica só a ligação para lá.
 */
function PendingList({ me, pending }: { me: CurrentUser; pending: AccountRequirement[] }) {
  const location = useLocation()
  const inPanel = me.roles.includes('INDEPENDENT_DRIVER') ? registrationSteps(pending) : []
  const listed = pending.filter((r) => !inPanel.includes(r))
  const to = sendPath(me, pending)
  const link = to && location.pathname !== to
  return (
    <div className="mt-2 space-y-2">
      {listed.length > 0 && (
        <div>
          <p className="font-semibold">Falta enviar:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {listed.map((r) => (
              <li key={requirementKey(r)}>
                {requirementLabel(r)}
                {r.rejectionNote && <span className="text-bad"> · recusado: {r.rejectionNote}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {inPanel.length > 0 && <p>Envie os documentos em «Complete o seu registo», na página inicial.</p>}
      {link && (inPanel.length > 0 || !me.roles.includes('INDEPENDENT_DRIVER')) && (
        <Link to={to} className="inline-block font-semibold underline underline-offset-2">
          {me.roles.includes('INDEPENDENT_DRIVER') ? 'Enviar os documentos' : 'Ir para os documentos da empresa'}
        </Link>
      )}
    </div>
  )
}

/**
 * Faixa do estado da conta em todas as áreas (T-00.05): conta à espera de validação, com o que falta enviar, ou conta
 * recusada, com o motivo e o pedido de nova análise.
 */
export function AccountNotice() {
  const { data: me } = useMe()
  const applies = showsAccountNotice(me)
  const status = useQuery({ queryKey: qk.accountStatus, queryFn: endpoints.accountStatus, enabled: applies })
  const resubmit = useAction(() => endpoints.resubmitAccount(), {
    success: 'Pedido enviado: a Via Media vai analisar a conta de novo',
    invalidate: [qk.me],
  })
  if (!me || !applies) return null
  const pending = status.data?.pending ?? []
  const lookup = status.isError && (
    <p className="mt-2">
      Não foi possível ver o que falta enviar.{' '}
      <button type="button" className="font-semibold underline underline-offset-2" onClick={() => void status.refetch()}>
        Tentar de novo
      </button>
    </p>
  )
  if (me.approval === 'PENDING')
    return (
      <Notice tone="amber" className="mb-4" title="Conta a aguardar validação">
        <p>A administração da Via Media confere os seus dados e documentos antes de ativar a conta. Até lá, as campanhas não ficam disponíveis.</p>
        {pending.length > 0 && <PendingList me={me} pending={pending} />}
        {lookup}
      </Notice>
    )
  const note = status.data?.approvalNote ?? me.approvalNote
  const holder = canResubmit(me)
  return (
    <Notice tone="red" className="mb-4" title="Conta recusada">
      <p>
        A Via Media não validou esta conta.
        {note ? (
          <>
            {' '}
            <strong>Motivo:</strong> {note}
          </>
        ) : (
          ' Fale connosco para saber o motivo.'
        )}
      </p>
      {pending.length > 0 && <PendingList me={me} pending={pending} />}
      {lookup}
      {holder ? (
        <div className="mt-3">
          <p className="mb-2">Depois de corrigir os dados, peça uma nova análise.</p>
          <Button size="sm" loading={resubmit.isPending} onClick={() => resubmit.mutate(undefined)}>
            Reenviar para análise
          </Button>
        </div>
      ) : (
        <p className="mt-2">Só o responsável da conta pode corrigir os dados e pedir uma nova análise.</p>
      )}
    </Notice>
  )
}
