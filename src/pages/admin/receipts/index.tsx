import { AmountCell, gross } from '@/components/admin/finance'
import { ClearFilters, DateFilter, FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { IssueNote } from '@/components/common/paymentIssue'
import { ReceiptReview } from '@/components/common/payments'
import { docOf, downloadReceiptsZip } from '@/components/common/receipts'
import type { PayoutRequest } from '@/shared/api/types'
import { date, dateTime, money, ORG_TYPE, PAYOUT_STATUS } from '@/shared/lib/format'
import { downloadBlob } from '@/shared/lib/zip'
import { Button, Card, Empty, ErrorBox, Loading, PageHeader, StatusBadge, Table, Td, Th } from '@/shared/ui/kit'
import { Download, Eye, FileSpreadsheet, FileText } from 'lucide-react'
import { receiptsCsv, useAllReceipts } from './container'
import './style.css'

export default function AllReceipts() {
  const { payouts, search, campaign, setCampaign, who, setWho, state, setState, payer, setPayer, when, selected, setSelected, viewing, setViewing, decide } =
    useAllReceipts()
  if (payouts.isLoading) return <Loading />
  if (payouts.error) return <ErrorBox error={payouts.error} />
  const all = payouts.data!.filter((p) => p.invoice).sort((a, b) => b.invoice!.uploadedAt.localeCompare(a.invoice!.uploadedAt))
  const found = all.filter((p) => search.match(p.beneficiaryName, p.campaignTitle, p.invoice!.fileName, p.iban))
  const keep = (p: PayoutRequest, skip?: string) =>
    (skip === 'campaign' || !campaign || p.campaignId === campaign) &&
    (skip === 'who' || !who || p.beneficiaryName === who) &&
    (skip === 'state' || !state || p.status === state) &&
    (skip === 'payer' || !payer || p.paidBy === payer) &&
    (skip === 'month' || when.match(p.invoice!.uploadedAt))
  const list = found.filter((p) => keep(p))
  const count = (skip: string, test: (p: PayoutRequest) => boolean) => found.filter((p) => keep(p, skip) && test(p)).length
  const campaigns = [...new Map(all.map((p) => [p.campaignId, p.campaignTitle])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt'))
  const people = [...new Set(all.map((p) => p.beneficiaryName))].sort((a, b) => a.localeCompare(b, 'pt'))
  const states = [...new Set(all.map((p) => p.status))]
  const filtered = search.active || !!(campaign || who || state || payer || when.active)
  const clear = () => {
    search.setQ('')
    setCampaign('')
    setWho('')
    setState('')
    setPayer('')
    when.clear()
  }
  const chosen = list.filter((p) => selected.includes(p.id))
  const target = chosen.length ? chosen : list
  const allPicked = list.length > 0 && chosen.length === list.length
  const canDecide = (p: PayoutRequest) => p.status === 'INVOICE_UPLOADED' && p.paidBy === 'VIA_MEDIA'
  const total = Math.round(list.reduce((s, p) => s + gross(p), 0) * 100) / 100
  const stamp = new Date().toISOString().slice(0, 10)
  return (
    <>
      <PageHeader
        title="Recibos"
        subtitle="Todas as faturas-recibo e recibos verdes enviados para a plataforma."
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download className="size-4" />}
              disabled={!target.length}
              onClick={() => void downloadReceiptsZip(`recibos_${stamp}`, target.map(docOf))}
            >
              {chosen.length ? `Descarregar (${chosen.length})` : 'Descarregar todos'}
            </Button>
            <Button
              variant="secondary"
              icon={<FileSpreadsheet className="size-4" />}
              disabled={!target.length}
              onClick={() => downloadBlob(new Blob([receiptsCsv(target)], { type: 'text/csv;charset=utf-8' }), `recibos_${stamp}.csv`)}
            >
              {chosen.length ? `Exportar CSV (${chosen.length})` : 'Exportar CSV'}
            </Button>
          </>
        }
      />
      <HowItWorks>
        <p>
          Aqui estão os recibos de todas as campanhas e em todos os estados: por conferir, conferidos, recusados e pagos. Também os das campanhas em que é a
          agência que paga aos participantes.
        </p>
        <p>
          Os que a Via Media paga e estão por conferir podem ser conferidos aqui. Descarregar e Exportar CSV levam os selecionados ou, sem seleção, todos os que
          a lista mostra.
        </p>
      </HowItWorks>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Quem enviou, campanha, ficheiro ou IBAN" />
        <FilterSelect
          searchable
          label="Campanha"
          all="Todas as campanhas"
          value={campaign}
          onChange={setCampaign}
          options={campaigns.map(([value, label]) => ({ value, label, count: count('campaign', (p) => p.campaignId === value) }))}
        />
        <FilterSelect
          searchable
          label="Quem enviou"
          all="Todos os participantes"
          value={who}
          onChange={setWho}
          options={people.map((n) => ({ value: n, label: n, count: count('who', (p) => p.beneficiaryName === n) }))}
        />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={state}
          onChange={setState}
          options={states.map((x) => ({ value: x, label: PAYOUT_STATUS[x][0], count: count('state', (p) => p.status === x) }))}
        />
        <FilterSelect
          label="Quem paga"
          all="Quem paga: todos"
          value={payer}
          onChange={setPayer}
          options={[
            { value: 'VIA_MEDIA', label: 'A Via Media', count: count('payer', (p) => p.paidBy === 'VIA_MEDIA') },
            { value: 'AGENCY', label: 'A agência ou a marca', count: count('payer', (p) => p.paidBy === 'AGENCY') },
          ]}
        />
        <DateFilter f={when} dates={all.map((p) => p.invoice!.uploadedAt)} label="Enviado" />
        <ClearFilters show={filtered} onClear={clear} />
      </ListToolbar>
      <Card>
        {!all.length ? (
          <Empty title="Ainda sem recibos" icon={<FileText className="size-5" />}>
            Os recibos aparecem aqui quando os participantes enviam a fatura-recibo ou o recibo verde.
          </Empty>
        ) : !list.length ? (
          <NoResults card={false} onClear={clear} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 text-[13px] text-graphite">
              <span className="mr-auto">
                {chosen.length ? (
                  <>
                    <strong>{chosen.length}</strong> selecionado{chosen.length === 1 ? '' : 's'}
                  </>
                ) : (
                  <>
                    <strong>{list.length}</strong> recibo{list.length === 1 ? '' : 's'} · <strong className="tabular">{money(total)}</strong> com IVA
                  </>
                )}
              </span>
            </div>
            <Table className="[&_table]:min-w-[900px]">
              <thead>
                <tr>
                  <Th className="w-8">
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos"
                      className="size-4 accent-[#0876f3]"
                      checked={allPicked}
                      onChange={() => setSelected(allPicked ? [] : list.map((p) => p.id))}
                    />
                  </Th>
                  <Th>Quem enviou</Th>
                  <Th>Campanha</Th>
                  <Th>Comprovativo</Th>
                  <Th className="text-right">Valor</Th>
                  <Th>Estado</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className={selected.includes(p.id) ? 'bg-electric-50/50' : undefined}>
                    <Td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar o recibo de ${p.beneficiaryName}`}
                        className="size-4 accent-[#0876f3]"
                        checked={selected.includes(p.id)}
                        onChange={() => setSelected((x) => (x.includes(p.id) ? x.filter((k) => k !== p.id) : [...x, p.id]))}
                      />
                    </Td>
                    <Td className="font-semibold">
                      {p.beneficiaryName}
                      <span className="block text-[12px] font-normal text-muted">{ORG_TYPE[p.beneficiaryType]}</span>
                    </Td>
                    <Td className="text-[13px]">
                      {p.campaignTitle}
                      <span className="block text-[12px] text-muted">
                        Prestação {p.installment} · paga {p.paidBy === 'AGENCY' ? 'a agência' : 'a Via Media'}
                      </span>
                    </Td>
                    <Td className="text-[13px]">
                      <span className="break-all">{p.invoice!.fileName}</span>
                      <span className="block text-[12px] text-muted">Enviado {dateTime(p.invoice!.uploadedAt)}</span>
                    </Td>
                    <AmountCell p={p} />
                    <Td>
                      <StatusBadge map={PAYOUT_STATUS} value={p.status} />
                      {p.paidAt && <span className="mt-1 block text-[11px] text-muted">Pago a {date(p.paidAt)}</span>}
                      <IssueNote issue={p.issue} />
                    </Td>
                    <Td className="text-right">
                      <Button size="sm" variant={canDecide(p) ? 'primary' : 'ghost'} icon={<Eye className="size-3.5" />} onClick={() => setViewing(p)}>
                        {canDecide(p) ? 'Conferir' : 'Ver'}
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
      </Card>
      <ReceiptReview
        key={viewing?.id ?? 'none'}
        payout={viewing}
        busy={decide.isPending}
        onClose={() => setViewing(null)}
        onOk={viewing && canDecide(viewing) ? () => decide.mutate({ id: viewing.id, ok: true }) : undefined}
        onReject={viewing && canDecide(viewing) ? (note) => decide.mutate({ id: viewing.id, ok: false, note }) : undefined}
      />
    </>
  )
}
