import { NoResults, SearchBox } from '@/components/common/listTools'
import { PaymentCampaignHeader } from '@/components/common/paymentCampaigns'
import { IssueNote, ResolveIssueButton } from '@/components/common/paymentIssue'
import { PAY } from '@/components/fleet/area'
import type { DriverPayment } from '@/shared/api/types'
import { date, money } from '@/shared/lib/format'
import { Button, Card, CardBody, CardHeader, cn, ErrorBox, Field, Input, Loading, Modal, Notice, Table, Tabs, Td, Th } from '@/shared/ui/kit'
import { HandCoins, Lock } from 'lucide-react'
import { monthName, PAYEE_KIND, useRepasseCampaignPage, useRepasseConfirm } from './container'
import './style.css'

export default function RepasseCampaignPage() {
  const { route, data, rate, setRate, picked, setPicked, confirming, setConfirming, search, parsed, save } = useRepasseCampaignPage()
  if (data.isLoading) return <Loading />
  if (data.error) return <ErrorBox error={data.error} />
  const d = data.data!
  const value = rate ?? (d.rate == null ? '' : String(d.rate).replace('.', ','))
  const invalid = parsed !== null && !(parsed > 0)
  const paidItems = d.items.filter((x) => x.paidAt)
  const unpaidItems = d.items.filter((x) => !x.paidAt)
  const paid = paidItems.length
  // A pesquisa procura pelo motorista, pela matrícula ou pelo mês.
  const plateOf = (driverId: string) => d.drivers.find((k) => k.id === driverId)?.plate
  const found = (x: DriverPayment) => search.match(x.driverName, plateOf(x.driverId), monthName(x.month))
  const tabItems = route.tab === 'topay' ? unpaidItems : paidItems
  const shown = tabItems.filter(found)
  // Só se seleciona o que ainda está por pagar, já tem valor e aparece na pesquisa.
  const payable = d.items.filter((x) => !x.paidAt && x.amount != null && found(x))
  const chosen = payable.filter((x) => picked.includes(x.key))
  const allPicked = payable.length > 0 && chosen.length === payable.length
  const total = Math.round(chosen.reduce((s, x) => s + (x.amount ?? 0), 0) * 100) / 100
  const toggle = (key: string) => setPicked((k) => (k.includes(key) ? k.filter((x) => x !== key) : [...k, key]))
  const who = (driverId: string) => {
    const x = d.drivers.find((k) => k.id === driverId)
    return x ? `${PAYEE_KIND[x.kind]} · ${x.plate}` : null
  }
  return (
    <>
      <PaymentCampaignHeader
        base={PAY}
        area="A pagar aos motoristas"
        title={d.campaignTitle}
        sub={`${date(d.startsOn)} → ${date(d.endsOn)}`}
        done={d.done}
        doneText="A campanha terminou e todos os repasses estão pagos."
      />
      <div className="space-y-5">
        <Card>
          <CardHeader
            title="Valor do repasse"
            subtitle="Um valor por mês, igual para todos os motoristas desta campanha."
            icon={<HandCoins className="size-4" />}
          />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Valor por mês para cada motorista (€)" className="w-full sm:w-72" error={invalid ? 'Indique um valor maior que zero.' : undefined}>
                <Input inputMode="decimal" value={value} onChange={(e) => setRate(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="Ex.: 55" />
              </Field>
              <Button disabled={parsed === null || invalid} loading={save.isPending} onClick={() => save.mutate(undefined)}>
                {d.rate == null ? 'Aplicar a todos' : 'Guardar valor'}
              </Button>
            </div>
            {d.rate == null && <Notice tone="amber">Indique o valor para gerar os repasses e poder marcar os pagamentos.</Notice>}
            {d.rate != null && paid > 0 && <p className="text-[12px] text-muted">Se mudar o valor, os meses já pagos ficam com o valor com que foram pagos.</p>}
          </CardBody>
        </Card>
        <div>
          <Tabs
            value={route.tab}
            onChange={route.setTab}
            tabs={[
              { id: 'topay', label: 'A pagar', count: unpaidItems.length },
              { id: 'paid', label: 'Pagos', count: paidItems.length },
            ]}
          />
          <Card>
            <CardHeader
              title={route.tab === 'topay' ? 'A pagar aos motoristas' : 'Pagos aos motoristas'}
              subtitle={
                route.tab === 'topay'
                  ? 'Um por motorista e por mês, a partir da instalação do vinil. Selecione os que já transferiu e marque como pagos: depois de confirmados, passam para Pagos e ficam bloqueados.'
                  : 'Os repasses já confirmados. Ficam bloqueados: já não se desmarcam.'
              }
            />
            {tabItems.length > 0 && (
              <div className="border-b border-line px-5 py-3">
                <SearchBox value={search.q} onChange={search.setQ} placeholder="Motorista, matrícula ou mês" />
              </div>
            )}
            {tabItems.length > 0 && !shown.length ? (
              <NoResults card={false} onClear={() => search.setQ('')} />
            ) : shown.length ? (
              <>
                {route.tab === 'topay' && payable.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
                    <span className="mr-auto text-[13px] text-graphite">
                      {chosen.length ? (
                        <>
                          <strong>{chosen.length}</strong> selecionado{chosen.length === 1 ? '' : 's'} · <strong className="tabular">{money(total)}</strong>
                        </>
                      ) : (
                        'Selecione os repasses para marcar vários de uma vez.'
                      )}
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => setPicked(allPicked ? [] : payable.map((x) => x.key))}>
                      {allPicked ? 'Limpar seleção' : 'Selecionar tudo'}
                    </Button>
                    <Button size="sm" icon={<Lock className="size-3.5" />} disabled={!chosen.length} onClick={() => setConfirming(chosen)}>
                      Marcar como pagos
                    </Button>
                  </div>
                )}
                <Table>
                  <thead>
                    <tr>
                      <Th className="w-8">
                        {route.tab === 'topay' && (
                          <input
                            type="checkbox"
                            aria-label="Selecionar todos"
                            className="size-4 accent-[#0876f3]"
                            checked={allPicked}
                            disabled={!payable.length}
                            onChange={() => setPicked(allPicked ? [] : payable.map((x) => x.key))}
                          />
                        )}
                      </Th>
                      <Th>Mês</Th>
                      <Th>Motorista</Th>
                      <Th className="text-right">Valor</Th>
                      <Th className="text-right">Situação</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((x) => (
                      <tr key={x.key} className={picked.includes(x.key) && !x.paidAt ? 'bg-electric-50/50' : undefined}>
                        <Td>
                          {x.paidAt ? (
                            <Lock className="size-3.5 text-ok" aria-label="Pago" />
                          ) : (
                            <input
                              type="checkbox"
                              aria-label={`Selecionar ${x.driverName}, ${monthName(x.month)}`}
                              title={x.amount == null ? 'Indique primeiro o valor do repasse' : undefined}
                              className="size-4 accent-[#0876f3]"
                              checked={picked.includes(x.key)}
                              disabled={x.amount == null}
                              onChange={() => toggle(x.key)}
                            />
                          )}
                        </Td>
                        <Td className="first-letter:uppercase">{monthName(x.month)}</Td>
                        <Td>
                          {/* Quem é, numa só linha com o pagamento: tipo de motorista e matrícula. */}
                          <span className="block font-semibold">{x.driverName}</span>
                          {who(x.driverId) && <span className="block text-[12px] text-muted">{who(x.driverId)}</span>}
                        </Td>
                        <Td className="tabular text-right">{x.amount == null ? <span className="text-warn">Por indicar</span> : money(x.amount)}</Td>
                        <Td className="text-right">
                          {/* Linha a linha: marca só este repasse, com a mesma confirmação. */}
                          {!x.paidAt && x.amount != null ? (
                            <Button size="sm" variant="secondary" icon={<Lock className="size-3.5" />} onClick={() => setConfirming([x])}>
                              Marcar como pago
                            </Button>
                          ) : (
                            <RepasseStatus x={x} />
                          )}
                          {x.issue && (
                            <div className="mt-1 flex flex-col items-end gap-1">
                              <IssueNote issue={x.issue} className="justify-end" />
                              <ResolveIssueButton kind="REPASSE" id={x.key} issue={x.issue} />
                            </div>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </>
            ) : (
              <CardBody>
                <p className="text-[13px] text-muted">
                  {route.tab === 'paid'
                    ? 'Ainda não confirmou nenhum repasse nesta campanha.'
                    : d.items.length
                      ? 'Nada por pagar: o que já pagou está em Pagos.'
                      : 'Os meses aparecem aqui a partir da instalação do vinil.'}
                </p>
              </CardBody>
            )}
          </Card>
        </div>
      </div>
      <RepasseConfirm items={confirming} onClose={() => setConfirming([])} onDone={(keys) => setPicked((k) => k.filter((x) => !keys.includes(x)))} />
    </>
  )
}

function RepasseStatus({ x }: { x: DriverPayment }) {
  if (x.paidAt)
    return (
      <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-ok" title="Confirmado: já não se pode desmarcar">
        <Lock className="size-3.5" /> Pago a {date(x.paidAt)}
      </span>
    )
  return <span className={cn('text-[13px]', x.amount == null ? 'text-muted' : 'text-graphite')}>Por pagar</span>
}

function RepasseConfirm({ items, onClose, onDone }: { items: DriverPayment[]; onClose: () => void; onDone: (keys: string[]) => void }) {
  // Marcar como pago pede confirmação e depois fica bloqueado: o histórico dos repasses não se desfaz por engano.
  const { mark, one, total } = useRepasseConfirm({ items, onClose, onDone })
  return (
    <Modal
      open={items.length > 0}
      onClose={onClose}
      title={one ? 'Confirmar o repasse' : `Confirmar ${items.length} repasses`}
      subtitle={one ? undefined : `Total ${money(total)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={<Lock className="size-4" />} loading={mark.isPending} onClick={() => mark.mutate(items.map((x) => x.key))}>
            Confirmar pagamento{one ? '' : 's'}
          </Button>
        </>
      }
    >
      {items.length > 0 && (
        <div className="space-y-3 text-sm text-graphite">
          {one ? (
            <p>
              Confirma que transferiu <strong>{money(one.amount ?? 0)}</strong> a <strong>{one.driverName}</strong>, referente a {monthName(one.month)} em{' '}
              {one.campaignTitle}?
            </p>
          ) : (
            <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto rounded-[10px] border border-line text-[13px]">
              {items.map((x) => (
                <li key={x.key} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-navy">{x.driverName}</span>
                    <span className="block text-[12px] text-muted first-letter:uppercase">{monthName(x.month)}</span>
                  </span>
                  <span className="tabular shrink-0 font-semibold">{money(x.amount ?? 0)}</span>
                </li>
              ))}
            </ul>
          )}
          <Notice tone="amber">
            Depois de confirmado{one ? '' : 's'}, {one ? 'o repasse fica bloqueado' : 'os repasses ficam bloqueados'} e já não se pode desmarcar.
          </Notice>
        </div>
      )}
    </Modal>
  )
}
