import { ClearFilters, DateFilter, FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { downloadReceiptsZip, ReceiptPreview } from '@/components/common/receipts'
import { ApiError } from '@/shared/api/client'
import type { PaymentProof, ProofFlow } from '@/shared/api/types'
import { dateTime, money } from '@/shared/lib/format'
import { downloadBlob } from '@/shared/lib/zip'
import { Badge, Button, Card, Empty, ErrorBox, FileField, KeyValues, Loading, Modal, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { Download, Eye, FileSpreadsheet, Paperclip, ReceiptText } from 'lucide-react'
import { docOf, FLOW, flowOf, proofsCsv, usePaymentProofs, useProofModal } from './container'
import './style.css'

export default function PaymentProofs() {
  const { q, search, flow, setFlow, campaign, setCampaign, payer, setPayer, has, setHas, when, open, setOpen } = usePaymentProofs()
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} />
  const all = q.data!
  const found = all.filter((p) => search.match(p.fromName, p.toName, p.campaignTitle, p.fileName, p.reference))
  const keep = (p: PaymentProof, skip?: string) =>
    (skip === 'flow' || !flow || flowOf(p.flow) === flow) &&
    (skip === 'campaign' || !campaign || p.campaignIds.includes(campaign)) &&
    (skip === 'payer' || !payer || p.fromName === payer) &&
    (skip === 'has' || !has || (has === 'YES') === !!p.fileName) &&
    (skip === 'month' || when.match(p.paidAt))
  const list = found.filter((p) => keep(p))
  const count = (skip: string, test: (p: PaymentProof) => boolean) => found.filter((p) => keep(p, skip) && test(p)).length
  const campaigns = [
    ...new Map(
      all.flatMap((p) => p.campaignIds.map((id, i) => [id, p.campaignIds.length === 1 ? p.campaignTitle : (p.campaignTitle.split(', ')[i] ?? id)] as const)),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], 'pt'))
  const payers = [...new Set(all.map((p) => p.fromName))].sort((a, b) => a.localeCompare(b, 'pt'))
  const filtered = search.active || !!(flow || campaign || payer || has || when.active)
  const clear = () => {
    search.setQ('')
    setFlow('')
    setCampaign('')
    setPayer('')
    setHas('')
    when.clear()
  }
  const withFile = list.filter((p) => p.fileName)
  const total = Math.round(list.reduce((s, p) => s + p.amount, 0) * 100) / 100
  const stamp = new Date().toISOString().slice(0, 10)
  return (
    <>
      <PageHeader
        title="Comprovativos"
        subtitle="As transferências feitas e o comprovativo de cada uma."
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download className="size-4" />}
              disabled={!withFile.length}
              onClick={() => void downloadReceiptsZip(`comprovativos_${stamp}`, withFile.map(docOf))}
            >
              Descarregar ({withFile.length})
            </Button>
            <Button
              variant="secondary"
              icon={<FileSpreadsheet className="size-4" />}
              disabled={!list.length}
              onClick={() => downloadBlob(new Blob([proofsCsv(list)], { type: 'text/csv;charset=utf-8' }), `comprovativos_${stamp}.csv`)}
            >
              Exportar CSV
            </Button>
          </>
        }
      />
      <HowItWorks>
        <p>Aqui estão os pagamentos já feitos em todos os fluxos: marca → agência, agência → Via Media, Via Media → participantes e agência → participantes.</p>
        <p>Quem paga anexa o comprovativo ao dar o pagamento como feito. Nos lotes pagos pelo ficheiro XML, a Via Media anexa aqui o comprovativo do banco.</p>
        <p>Descarregar e Exportar CSV levam o que a lista mostra.</p>
      </HowItWorks>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Quem pagou, quem recebeu, campanha ou ficheiro" />
        <FilterSelect
          label="Fluxo"
          all="Todos os fluxos"
          value={flow}
          onChange={setFlow}
          options={(Object.keys(FLOW) as ProofFlow[])
            .filter((f) => f !== 'PLATFORM_SINGLE')
            .map((f) => ({ value: f, label: FLOW[f], count: count('flow', (p) => flowOf(p.flow) === f) }))}
        />
        <FilterSelect
          searchable
          label="Campanha"
          all="Todas as campanhas"
          value={campaign}
          onChange={setCampaign}
          options={campaigns.map(([value, label]) => ({ value, label, count: count('campaign', (p) => p.campaignIds.includes(value)) }))}
        />
        <FilterSelect
          searchable
          label="Quem pagou"
          all="Quem pagou: todos"
          value={payer}
          onChange={setPayer}
          options={payers.map((n) => ({ value: n, label: n, count: count('payer', (p) => p.fromName === n) }))}
        />
        <FilterSelect
          label="Comprovativo"
          all="Com e sem comprovativo"
          value={has}
          onChange={setHas}
          options={[
            { value: 'YES', label: 'Com comprovativo', count: count('has', (p) => !!p.fileName) },
            { value: 'NO', label: 'Sem comprovativo', count: count('has', (p) => !p.fileName) },
          ]}
        />
        <DateFilter f={when} dates={all.map((p) => p.paidAt)} label="Pago" />
        <ClearFilters show={filtered} onClear={clear} />
      </ListToolbar>
      <Card>
        {!all.length ? (
          <Empty title="Ainda sem pagamentos feitos" icon={<ReceiptText className="size-5" />}>
            Os comprovativos aparecem aqui quando os pagamentos são feitos.
          </Empty>
        ) : !list.length ? (
          <NoResults card={false} onClear={clear} />
        ) : (
          <>
            <div className="border-b border-line px-5 py-3 text-[13px] text-graphite">
              <strong>{list.length}</strong> pagamento{list.length === 1 ? '' : 's'} · <strong className="tabular">{money(total)}</strong>
              {list.length > withFile.length && <span className="text-amber-700"> · {list.length - withFile.length} sem comprovativo</span>}
            </div>
            <Table className="[&_table]:min-w-[900px]">
              <thead>
                <tr>
                  <Th>Pago em</Th>
                  <Th>Quem pagou → quem recebeu</Th>
                  <Th>Campanha</Th>
                  <Th className="text-right">Valor</Th>
                  <Th>Comprovativo</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpen(p)}>
                    <Td className="text-[13px] whitespace-nowrap">{dateTime(p.paidAt)}</Td>
                    <Td className="text-[13px]">
                      <span className="font-semibold">{p.fromName}</span> → {p.toName}
                      <span className="block text-[12px] text-muted">
                        {FLOW[p.flow]}
                        {p.flow === 'PLATFORM_BATCH' ? ' · lote do XML' : p.flow === 'PLATFORM_SINGLE' ? ' · pago à parte' : ''}
                      </span>
                    </Td>
                    <Td className="max-w-[240px] text-[13px]">
                      {p.campaignTitle || '—'}
                      {p.installment && <span className="block text-[12px] text-muted">Prestação {p.installment}</span>}
                      {p.reference && <span className="block text-[12px] text-muted">Lote {p.reference}</span>}
                    </Td>
                    <Td className="tabular text-right font-semibold">{money(p.amount)}</Td>
                    <Td className="text-[13px]">
                      {p.fileName ? <span className="break-all">{p.fileName}</span> : <Badge tone="amber">Sem comprovativo</Badge>}
                    </Td>
                    <Td className="text-right">
                      <Button
                        size="sm"
                        variant={!p.fileName && p.flow === 'PLATFORM_BATCH' ? 'primary' : 'secondary'}
                        icon={
                          p.fileName ? (
                            <Eye className="size-3.5" />
                          ) : !p.fileName && p.flow === 'PLATFORM_BATCH' ? (
                            <Paperclip className="size-3.5" />
                          ) : undefined
                        }
                        onClick={() => setOpen(p)}
                      >
                        {p.fileName ? 'Ver' : p.flow === 'PLATFORM_BATCH' ? 'Anexar' : 'Detalhes'}
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        )}
      </Card>
      {open && <ProofModal p={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function ProofModal({ p, onClose }: { p: PaymentProof; onClose: () => void }) {
  const { file, setFile, errors, setErrors, canAttach, attach } = useProofModal({ p, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={`${p.fromName} → ${p.toName}`}
      subtitle={FLOW[p.flow]}
      footer={
        canAttach ? (
          <Button
            icon={<Paperclip className="size-4" />}
            disabled={!file}
            loading={attach.isPending}
            onClick={() => attach.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
          >
            {p.fileName ? 'Substituir comprovativo' : 'Anexar comprovativo'}
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <div className="space-y-4 text-[13px]">
        <KeyValues
          items={[
            ['Pago em', dateTime(p.paidAt)],
            ['Valor', money(p.amount)],
            ['Campanha', p.campaignTitle || '—'],
            [p.reference ? 'Lote' : 'Prestação', p.reference ? `${p.reference} · ${p.items} transferência${p.items === 1 ? '' : 's'}` : (p.installment ?? '—')],
          ]}
        />
        {p.fileName ? (
          <ReceiptPreview doc={docOf(p)} className="h-[420px]" />
        ) : (
          <p className="rounded-[10px] bg-amber-50 p-3 text-amber-900">
            {p.flow === 'PLATFORM_BATCH'
              ? 'Ainda sem o comprovativo do banco: anexe-o depois de fazer as transferências do lote.'
              : p.flow === 'AGENCY_TO_PARTICIPANT' || p.flow === 'PLATFORM_SINGLE'
                ? 'Pagamento dado como feito sem comprovativo. Se o dinheiro não chegou, quem recebe reporta o problema e anexa o que for preciso na conversa.'
                : 'Quem pagou não anexou o comprovativo.'}
          </p>
        )}
        {canAttach && (
          <FileField
            label="Comprovativo do banco"
            value={file}
            onChange={setFile}
            error={errors.proofName}
            hint="O PDF ou a imagem do extrato com as transferências do lote."
          />
        )}
      </div>
    </Modal>
  )
}
