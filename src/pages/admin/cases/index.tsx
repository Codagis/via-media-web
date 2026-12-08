import { AlertsPanel } from '@/components/admin/alerts'
import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { ProblemList } from '@/components/common/problems'
import { dateTime, INCIDENT_TYPE } from '@/shared/lib/format'
import { Badge, Button, Card, Empty, Input, KeyValues, Loading, Modal, Notice, PageHeader, Table, Tabs, Td, Th } from '@/shared/ui/kit'
import { CircleCheck } from 'lucide-react'
import { type IncidentRow, useCases, useIncidentModal, useWithdrawalModal, WITHDRAWAL_STATE, type WithdrawalRow } from './container'
import './style.css'
import { confirmAction } from '@/shared/ui/feedback'

export default function Cases() {
  const {
    fin,
    ops,
    tab,
    setTab,
    alerts,
    issues,
    w,
    inc,
    openW,
    setOpenW,
    openI,
    setOpenI,
    search,
    state,
    setState,
    wList,
    iList,
    clear,
    loading,
    total,
    shown,
  } = useCases()
  return (
    <>
      <PageHeader title="Problemas" subtitle="Pagamentos com problema, desistências, incidentes, alertas e bloqueios." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          ...(fin ? [{ id: 'p' as const, label: 'Pagamentos', count: issues.data?.filter((x) => x.status !== 'RESOLVED').length }] : []),
          ...(ops
            ? [
                { id: 'w' as const, label: 'Desistências', count: w.data?.filter((x) => x.status === 'PENDING').length },
                { id: 'i' as const, label: 'Incidentes', count: inc.data?.filter((x) => x.status === 'OPEN').length },
                { id: 'a' as const, label: 'Alertas e bloqueios', count: alerts.data?.filter((x) => x.appeal?.status === 'PENDING').length },
              ]
            : []),
        ]}
      />
      {tab === 'p' ? (
        <>
          <Notice tone="neutral" className="mb-4">
            Os pagamentos em que a Via Media é uma das partes, e os que agências, marcas, frotas e motoristas não resolveram entre si e trouxeram para a Via
            Media.
          </Notice>
          <ProblemList base="/admin" escalatedOnly />
        </>
      ) : tab === 'a' ? (
        <AlertsPanel />
      ) : (
        <>
          <ListToolbar>
            <SearchBox value={search.q} onChange={search.setQ} placeholder="Matrícula, campanha ou pessoa" />
            <FilterSelect
              label="Estado"
              all="Todos os estados"
              value={state}
              onChange={setState}
              options={[
                { value: 'OPEN', label: tab === 'w' ? 'Por analisar' : 'Abertos' },
                { value: 'DONE', label: tab === 'w' ? 'Decididos' : 'Resolvidos' },
              ]}
            />
          </ListToolbar>
          <Card>
            {loading ? (
              <Loading />
            ) : !total ? (
              <Empty title={tab === 'w' ? 'Sem desistências' : 'Sem incidentes'} icon={<CircleCheck className="size-5" />} />
            ) : !shown ? (
              <NoResults card={false} onClear={clear} />
            ) : tab === 'w' ? (
              <Table className="[&_table]:min-w-[760px]">
                <thead>
                  <tr>
                    <Th>Matrícula e campanha</Th>
                    <Th>Quem desistiu</Th>
                    <Th>Motivo</Th>
                    <Th>Estado</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {wList.map((x) => (
                    <tr key={x.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpenW(x)}>
                      <Td className="font-semibold">
                        {x.plate}
                        <span className="block text-[12px] font-normal text-muted">{x.campaignTitle}</span>
                      </Td>
                      <Td className="text-[13px]">
                        {x.userName}
                        <span className="block text-[12px] text-muted">
                          {x.orgName} · {dateTime(x.createdAt)}
                        </span>
                      </Td>
                      <Td className="text-[13px]">
                        <span className="block max-w-[260px] truncate" title={x.reason}>
                          {x.reason}
                        </span>
                        <span className="block text-[12px] text-muted">
                          {x.attachmentName ? 'Com comprovativo' : x.declaration ? 'Com declaração' : 'Sem comprovativo'}
                        </span>
                      </Td>
                      <Td>
                        <Badge tone={WITHDRAWAL_STATE[x.status][1]}>{WITHDRAWAL_STATE[x.status][0]}</Badge>
                      </Td>
                      <Td className="text-right">
                        <Button size="sm" variant={x.status === 'PENDING' ? 'primary' : 'secondary'} onClick={() => setOpenW(x)}>
                          {x.status === 'PENDING' ? 'Analisar' : 'Ver'}
                        </Button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Table className="[&_table]:min-w-[760px]">
                <thead>
                  <tr>
                    <Th>Matrícula e campanha</Th>
                    <Th>Tipo</Th>
                    <Th>Descrição</Th>
                    <Th>Estado</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {iList.map((x) => (
                    <tr key={x.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpenI(x)}>
                      <Td className="font-semibold">
                        {x.plate}
                        <span className="block text-[12px] font-normal text-muted">{x.campaignTitle}</span>
                      </Td>
                      <Td className="text-[13px]">
                        {INCIDENT_TYPE[x.type]}
                        <span className="block text-[12px] text-muted">
                          {x.reporterName} · {dateTime(x.createdAt)}
                        </span>
                      </Td>
                      <Td className="text-[13px]">
                        <span className="block max-w-[260px] truncate" title={x.description}>
                          {x.description}
                        </span>
                      </Td>
                      <Td>
                        <Badge tone={x.status === 'OPEN' ? 'amber' : 'green'}>{x.status === 'OPEN' ? 'Aberto' : 'Resolvido'}</Badge>
                      </Td>
                      <Td className="text-right">
                        <Button size="sm" variant={x.status === 'OPEN' ? 'primary' : 'secondary'} onClick={() => setOpenI(x)}>
                          {x.status === 'OPEN' ? 'Analisar' : 'Ver'}
                        </Button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
      {openW && <WithdrawalModal key={openW.id} x={openW} onClose={() => setOpenW(null)} />}
      {openI && <IncidentModal key={openI.id} x={openI} onClose={() => setOpenI(null)} />}
    </>
  )
}

function WithdrawalModal({ x, onClose }: { x: WithdrawalRow; onClose: () => void }) {
  const { note, setNote, decide, pending } = useWithdrawalModal({ x, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={`Desistência · ${x.plate}`}
      subtitle={x.campaignTitle}
      footer={
        pending ? (
          <>
            <Button
              variant="danger"
              loading={decide.isPending && decide.variables === 'BLOCKED'}
              onClick={async () =>
                (await confirmAction({
                  title: 'Bloquear definitivamente?',
                  body: 'A pessoa só poderá ver o histórico, os pagamentos pendentes e recorrer.',
                  confirmLabel: 'Bloquear',
                  danger: true,
                })) && decide.mutate('BLOCKED')
              }
            >
              Bloquear
            </Button>
            <Button variant="secondary" loading={decide.isPending && decide.variables === 'WARNED'} onClick={() => decide.mutate('WARNED')}>
              Enviar alerta
            </Button>
            <Button variant="success" loading={decide.isPending && decide.variables === 'ACCEPTED'} onClick={() => decide.mutate('ACCEPTED')}>
              Aceitar
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <div className="space-y-3 text-[13px]">
        <KeyValues
          items={[
            ['Quem desistiu', `${x.userName} · ${x.orgName}`],
            ['Pedido em', dateTime(x.createdAt)],
            ['Estado', <Badge tone={WITHDRAWAL_STATE[x.status][1]}>{WITHDRAWAL_STATE[x.status][0]}</Badge>],
            [x.attachmentName ? 'Comprovativo' : 'Declaração', x.attachmentName ?? (x.declaration ? `“${x.declaration}”` : 'Sem comprovativo')],
          ]}
        />
        <p className="rounded-[10px] bg-surface p-3 text-sm">{x.reason}</p>
        {pending ? (
          <Input placeholder="Nota para o utilizador" value={note} onChange={(e) => setNote(e.target.value)} />
        ) : (
          x.decisionNote && <p className="text-muted">Nota: {x.decisionNote}</p>
        )}
      </div>
    </Modal>
  )
}

function IncidentModal({ x, onClose }: { x: IncidentRow; onClose: () => void }) {
  const { note, setNote, resolve, open } = useIncidentModal({ x, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={`${INCIDENT_TYPE[x.type]} · ${x.plate}`}
      subtitle={x.campaignTitle}
      footer={
        open ? (
          <>
            <Button variant="secondary" loading={resolve.isPending && resolve.variables === false} onClick={() => resolve.mutate(false)}>
              Terminar participação
            </Button>
            <Button loading={resolve.isPending && resolve.variables === true} onClick={() => resolve.mutate(true)}>
              Resolvido, continua
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <div className="space-y-3 text-[13px]">
        <KeyValues
          items={[
            ['Reportado por', x.reporterName],
            ['Em', dateTime(x.createdAt)],
          ]}
        />
        <p className="rounded-[10px] bg-surface p-3 text-sm">{x.description}</p>
        {open ? (
          <Input placeholder="Resolução" value={note} onChange={(e) => setNote(e.target.value)} />
        ) : (
          <p className="text-muted">Resolução: {x.resolution}</p>
        )}
      </div>
    </Modal>
  )
}
