import { PlanFeatureList } from '@/components/admin/plans'
import { ClearFilters, FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import type { ServicePlan } from '@/shared/api/types'
import { date, money, PLAN_FEATURE, PLAN_FEATURES } from '@/shared/lib/format'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  cn,
  Empty,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Table,
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/shared/ui/kit'
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react'
import { useCharges, usePlanCards, usePlanModal, usePlansPage } from './container'
import './style.css'

function PlanModal({ plan, onClose }: { plan: ServicePlan | null; onClose: () => void }) {
  const { f, setF, errors, setErrors, save, toggle } = usePlanModal({ plan, onClose })
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={plan ? `Editar o plano ${plan.name}` : 'Novo plano'}
      subtitle="O preço vale para as campanhas publicadas a partir de agora; as funções mudam já para quem está no plano."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => save.mutate(undefined, { onError: (e) => setErrors((e as { fieldErrors?: Record<string, string> }).fieldErrors ?? {}) })}
          >
            {plan ? 'Guardar' : 'Criar plano'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" error={errors.name} required>
          <Input value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} placeholder="Ex.: Profissional" />
        </Field>
        <Field label="Valor por carro e por mês (€)" error={errors.pricePerVehicle} hint="Sem IVA. Cobrado por cada carro ativo na campanha." required>
          <Input
            type="number"
            min={0}
            step={0.5}
            value={f.pricePerVehicle}
            onChange={(e) => setF((x) => ({ ...x, pricePerVehicle: Number(e.target.value) }))}
            className="tabular"
          />
        </Field>
        <Field label="Descrição" className="sm:col-span-2">
          <Textarea
            rows={2}
            value={f.description}
            onChange={(e) => setF((x) => ({ ...x, description: e.target.value }))}
            placeholder="Para quem é este plano."
          />
        </Field>
        <div className="sm:col-span-2">
          <p className="mb-2 text-[13px] font-semibold text-graphite">Funções incluídas</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {PLAN_FEATURES.map((k) => (
              <div key={k} className={k === 'CAMPAIGNS' ? 'pointer-events-none opacity-70' : undefined}>
                <Checkbox
                  checked={k === 'CAMPAIGNS' || f.features.includes(k)}
                  onChange={(on) => toggle(k, on)}
                  label={PLAN_FEATURE[k].label}
                  description={PLAN_FEATURE[k].hint}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

function PlanCards() {
  const { data, isLoading, editing, setEditing, archive } = usePlanCards()
  if (isLoading) return <Loading />
  return (
    <>
      <div className="mb-3 flex justify-end">
        <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Novo plano
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.map((p) => (
          <Card key={p.id} className={cn('flex flex-col', p.archived && 'opacity-60')}>
            <CardBody className="flex flex-1 flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[17px] font-bold text-navy">{p.name}</p>
                  <p className="text-[12px] text-muted">{p.agencies === 1 ? '1 empresa' : `${p.agencies ?? 0} empresas`} neste plano</p>
                </div>
                {p.archived && <Badge tone="neutral">Arquivado</Badge>}
              </div>
              <p className="tabular text-[26px] leading-none font-bold text-electric">
                {money(p.pricePerVehicle)}
                <span className="ml-1 text-[13px] font-medium whitespace-nowrap text-muted">por carro / mês</span>
              </p>
              {p.description && <p className="text-[13px] text-graphite">{p.description}</p>}
              <div className="flex-1 border-t border-line pt-3">
                <PlanFeatureList plan={p} />
              </div>
              <div className="flex gap-2 border-t border-line pt-3">
                <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(p)}>
                  Editar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={p.archived ? <RotateCcw className="size-3.5" /> : <Archive className="size-3.5" />}
                  loading={archive.isPending && archive.variables?.id === p.id}
                  onClick={() => archive.mutate(p)}
                >
                  {p.archived ? 'Voltar a disponibilizar' : 'Arquivar'}
                </Button>
              </div>
            </CardBody>
          </Card>
        ))}
      </div>
      {editing && <PlanModal plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function Charges() {
  const { data, isLoading, search, agency, setAgency, status, setStatus, pay, found, list, agencies, filtered, clear, open } = useCharges()
  if (isLoading) return <Loading />
  if (!data.length)
    return (
      <Card>
        <Empty title="Ainda sem cobranças">As cobranças aparecem quando uma campanha ativa: uma por cada data de pagamento aos participantes.</Empty>
      </Card>
    )
  return (
    <>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Agência, campanha ou plano" />
        <FilterSelect
          searchable
          label="Agência"
          all="Todas as agências"
          value={agency}
          onChange={setAgency}
          options={agencies.map((a) => ({ value: a, label: a, count: found.filter((c) => c.agencyName === a).length }))}
        />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'PENDING', label: 'Por receber', count: found.filter((c) => c.status === 'PENDING').length },
            { value: 'PAID', label: 'Pagas', count: found.filter((c) => c.status === 'PAID').length },
          ]}
        />
        <ClearFilters show={filtered} onClear={clear} />
      </ListToolbar>
      {!list.length ? (
        <NoResults onClear={clear} />
      ) : (
        <Card>
          <CardHeader title="Cobranças dos planos" subtitle={`Por receber nesta lista: ${money(open)}`} />
          <Table>
            <thead>
              <tr>
                <Th>Agência</Th>
                <Th>Campanha</Th>
                <Th>Cálculo</Th>
                <Th>Data</Th>
                <Th className="text-right">Valor</Th>
                <Th>Estado</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <Td className="font-semibold">
                    {c.agencyName}
                    <span className="block text-[12px] font-normal text-muted">Plano {c.planName}</span>
                  </Td>
                  <Td>{c.campaignTitle}</Td>
                  <Td className="tabular text-[13px] whitespace-nowrap">
                    {c.vehicles} {c.vehicles === 1 ? 'carro' : 'carros'} × {money(c.pricePerVehicle)}
                    {c.months > 1 ? ` × ${c.months} meses` : ''}
                  </Td>
                  <Td className="whitespace-nowrap">{date(c.dueOn)}</Td>
                  <Td className="tabular text-right font-semibold">{money(c.amount)}</Td>
                  <Td>
                    {c.status === 'PAID' ? (
                      <Badge tone="green">Paga</Badge>
                    ) : (
                      <Button size="sm" variant="secondary" loading={pay.isPending && pay.variables === c.id} onClick={() => pay.mutate(c.id)}>
                        Marcar como paga
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </>
  )
}

export default function PlansPage() {
  const { tab, setTab } = usePlansPage()
  return (
    <>
      <PageHeader title="Planos" subtitle="Os planos das empresas de publicidade: o valor por carro e as funções de cada um." />
      <HowItWorks>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            A empresa de publicidade escolhe o plano ao criar a conta e pode mudar depois. A Via Media também pode mudar o plano de uma conta, em Utilizadores.
          </li>
          <li>
            A Via Media cobra o valor do plano por cada carro ativo e por mês. A cobrança é gerada quando a campanha ativa, nas mesmas datas em que se pagam os
            participantes.
          </li>
          <li>Exemplo: 50 carros num plano de 5 € dão 250 € por mês, durante os meses da campanha.</li>
          <li>Mudar o preço de um plano vale para as campanhas publicadas a seguir. As funções mudam já para quem está no plano.</li>
        </ul>
      </HowItWorks>
      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'plans', label: 'Planos' },
            { id: 'charges', label: 'Cobranças' },
          ]}
        />
      </div>
      {tab === 'plans' ? <PlanCards /> : <Charges />}
    </>
  )
}
