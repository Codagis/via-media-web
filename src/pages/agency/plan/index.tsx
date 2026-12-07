import { PlanFeatureList } from '@/components/admin/plans'
import { date, money, PLAN_FEATURE } from '@/shared/lib/format'
import { Badge, Button, Card, CardBody, CardHeader, cn, Empty, Loading, Modal, Notice, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { usePlanPage } from './container'
import './style.css'

export default function PlanPage() {
  const { data, isLoading, changing, setChanging, change, isAdmin } = usePlanPage()
  if (isLoading || !data) return <Loading />
  const { plan, plans, charges } = data
  const open = charges.filter((c) => c.status === 'PENDING')
  return (
    <>
      <PageHeader title="O meu plano" subtitle="O valor que paga à Via Media por cada carro ativo e as funções incluídas." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card className="border-electric/40 ring-2 ring-electric/10">
          <CardBody className="space-y-3">
            <Badge tone="blue">Plano atual</Badge>
            <p className="text-[22px] font-bold text-navy">{plan.name}</p>
            <p className="tabular text-[28px] leading-none font-bold text-electric">
              {money(plan.pricePerVehicle)}
              <span className="ml-1 text-[13px] font-medium whitespace-nowrap text-muted">por carro / mês</span>
            </p>
            {plan.description && <p className="text-[13px] text-graphite">{plan.description}</p>}
            <div className="border-t border-line pt-3">
              <PlanFeatureList plan={plan} />
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Como é cobrado" />
          <CardBody className="space-y-3 text-[13px] text-graphite">
            <p>A Via Media cobra o valor do plano por cada carro ativo e por mês, enquanto a campanha durar.</p>
            <p>A cobrança é gerada quando a campanha ativa (com os carros instalados) e vence nas mesmas datas em que se pagam os participantes.</p>
            <p className="rounded-[10px] bg-surface p-3">
              Exemplo: 50 carros × {money(plan.pricePerVehicle)} = <strong className="tabular">{money(50 * plan.pricePerVehicle)}</strong> por mês.
            </p>
            <p className="text-muted">
              Mudar de plano vale para as campanhas que publicar a partir de agora. As que já estão publicadas ficam com o preço que tinham.
            </p>
          </CardBody>
        </Card>
      </div>

      {plans.some((p) => p.id !== plan.id) && (
        <>
          <h2 className="mt-6 mb-3 text-[15px] font-bold">Outros planos</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {plans
              .filter((p) => p.id !== plan.id)
              .map((p) => (
                <Card key={p.id} className="flex flex-col">
                  <CardBody className="flex flex-1 flex-col gap-3">
                    <p className="text-[17px] font-bold text-navy">{p.name}</p>
                    <p className="tabular text-[22px] leading-none font-bold text-electric">
                      {money(p.pricePerVehicle)}
                      <span className="ml-1 text-[13px] font-medium whitespace-nowrap text-muted">por carro / mês</span>
                    </p>
                    {p.description && <p className="text-[13px] text-graphite">{p.description}</p>}
                    <div className="flex-1 border-t border-line pt-3">
                      <PlanFeatureList plan={p} compact />
                    </div>
                    {isAdmin && (
                      <Button variant="secondary" onClick={() => setChanging(p)}>
                        Mudar para o {p.name}
                      </Button>
                    )}
                  </CardBody>
                </Card>
              ))}
          </div>
          {!isAdmin && <p className="mt-2 text-[12px] text-muted">Só o administrador da empresa pode mudar de plano.</p>}
        </>
      )}

      <Card className="mt-6">
        <CardHeader
          title="Cobranças do plano"
          subtitle={open.length ? `${open.length} por pagar · ${money(open.reduce((s, c) => s + c.amount, 0))}` : 'Tudo pago'}
        />
        {charges.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Campanha</Th>
                <Th>Cálculo</Th>
                <Th>Data</Th>
                <Th className="text-right">Valor</Th>
                <Th>Estado</Th>
              </tr>
            </thead>
            <tbody>
              {charges.map((c) => (
                <tr key={c.id}>
                  <Td>
                    {c.campaignTitle}
                    <span className="block text-[12px] text-muted">Plano {c.planName}</span>
                  </Td>
                  <Td className="tabular text-[13px] whitespace-nowrap">
                    {c.vehicles} {c.vehicles === 1 ? 'carro' : 'carros'} × {money(c.pricePerVehicle)}
                    {c.months > 1 ? ` × ${c.months} meses` : ''}
                  </Td>
                  <Td className="whitespace-nowrap">{date(c.dueOn)}</Td>
                  <Td className="tabular text-right font-semibold">{money(c.amount)}</Td>
                  <Td>{c.status === 'PAID' ? <Badge tone="green">Paga</Badge> : <Badge tone="amber">Por pagar</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <CardBody>
            <Empty title="Ainda sem cobranças">Aparecem aqui quando uma campanha sua ativar.</Empty>
          </CardBody>
        )}
      </Card>

      <Modal
        open={!!changing}
        onClose={() => setChanging(null)}
        title={changing ? `Mudar para o plano ${changing.name}?` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setChanging(null)}>
              Cancelar
            </Button>
            <Button loading={change.isPending} onClick={() => changing && change.mutate(changing)}>
              Mudar de plano
            </Button>
          </>
        }
      >
        {changing && (
          <div className={cn('space-y-3 text-sm text-graphite')}>
            <p>
              Passa a pagar <strong className="tabular">{money(changing.pricePerVehicle)}</strong> por carro e por mês (hoje paga {money(plan.pricePerVehicle)}
              ).
            </p>
            <p>Vale para as campanhas que publicar a partir de agora. As funções mudam já.</p>
            {plan.features.some((f) => !changing.features.includes(f)) && (
              <Notice tone="amber" title="Perde estas funções">
                {plan.features
                  .filter((f) => !changing.features.includes(f))
                  .map((f) => PLAN_FEATURE[f].label)
                  .join(', ')}
                .
              </Notice>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
