import type { CampaignReceipt, PayoutRequest, PayoutStatus } from '@/shared/api/types'
import { getStoredFile, type StoredFile } from '@/shared/lib/fileStore'
import { dateTime, formatIban, money, ORG_TYPE, PAYOUT_STATUS } from '@/shared/lib/format'
import { downloadBlob, placeholderPdf, zipFiles } from '@/shared/lib/zip'
import { ComboBox } from '@/shared/ui/inputs'
import { Button, Card, CardHeader, cn, Empty, Field, Modal, Notice, StatusBadge, Table, Td, Textarea, Th } from '@/shared/ui/kit'
import { CircleCheck, Download, Eye, FileText } from 'lucide-react'
import { useEffect, useState } from 'react'

export const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w.-]+/g, '_')

export type ReceiptDoc = { campaignTitle: string; beneficiaryName: string; fileName: string; fileId?: string | null; amount: number; uploadedAt: string }

export const docOf = (p: PayoutRequest): ReceiptDoc => ({
  campaignTitle: p.campaignTitle,
  beneficiaryName: p.beneficiaryName,
  fileName: p.invoice!.fileName,
  fileId: p.invoice!.fileId,
  amount: p.invoice!.amount,
  uploadedAt: p.invoice!.uploadedAt,
})

export function receiptPdf(r: ReceiptDoc) {
  return placeholderPdf([
    r.campaignTitle,
    `Emitido por: ${r.beneficiaryName}`,
    `Ficheiro original: ${r.fileName}`,
    `Valor: ${money(r.amount)}`,
    `Carregado: ${dateTime(r.uploadedAt)}`,
    'Copia de demonstracao gerada pela Via Media.',
  ])
}

export const extOf = (name: string) => name.match(/\.\w+$/)?.[0] ?? '.pdf'

export const fileNameOf = (r: ReceiptDoc, i: number, ext = '.pdf') =>
  `${String(i + 1).padStart(2, '0')}_${slug(r.beneficiaryName)}_${slug(r.fileName.replace(/\.\w+$/, ''))}${ext}`

export async function receiptFile(r: ReceiptDoc): Promise<{ blob: Blob; real: StoredFile | null }> {
  const real = r.fileId ? await getStoredFile(r.fileId) : null
  return { blob: real?.blob ?? new Blob([receiptPdf(r) as BlobPart], { type: 'application/pdf' }), real }
}

export async function downloadReceiptsZip(zipName: string, receipts: ReceiptDoc[]) {
  const many = new Set(receipts.map((r) => r.campaignTitle)).size > 1
  const files = await Promise.all(
    receipts.map(async (r, i) => {
      const { blob, real } = await receiptFile(r)
      return {
        name: `${many ? `${slug(r.campaignTitle)}/` : ''}${fileNameOf(r, i, real ? extOf(real.name) : '.pdf')}`,
        data: new Uint8Array(await blob.arrayBuffer()),
      }
    }),
  )
  downloadBlob(zipFiles(files), `${slug(zipName)}.zip`)
}

export async function downloadReceipt(r: ReceiptDoc) {
  const { blob, real } = await receiptFile(r)
  downloadBlob(blob, real ? real.name : fileNameOf(r, 0))
}

export function downloadReceipts(campaignTitle: string, receipts: CampaignReceipt[]) {
  void downloadReceiptsZip(
    `recibos_${campaignTitle}`,
    receipts.map((r) => ({ ...r, campaignTitle })),
  )
}

export function ReceiptPreview({ doc, className }: { doc: ReceiptDoc; className?: string }) {
  const [shown, setShown] = useState<{ url: string; kind: 'pdf' | 'image' | 'other'; real: boolean }>()
  const key = `${doc.campaignTitle}|${doc.beneficiaryName}|${doc.fileName}|${doc.uploadedAt}|${doc.fileId ?? ''}`
  useEffect(() => {
    let url: string | null = null
    let gone = false
    void receiptFile(doc).then(({ blob, real }) => {
      if (gone) return
      url = URL.createObjectURL(blob)
      const type = real?.type || 'application/pdf'
      setShown({ url, kind: type === 'application/pdf' ? 'pdf' : type.startsWith('image/') && !/hei[cf]/.test(type) ? 'image' : 'other', real: !!real })
    })
    return () => {
      gone = true
      if (url) URL.revokeObjectURL(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return (
    <div className={cn('overflow-hidden rounded-lg border border-line bg-surface', className)}>
      {!shown ? (
        <div className="h-[52vh]" />
      ) : shown.kind === 'pdf' ? (
        <iframe title={`Recibo de ${doc.beneficiaryName}`} src={shown.url} className="h-[52vh] w-full" />
      ) : shown.kind === 'image' ? (
        <div className="grid h-[52vh] place-items-center overflow-auto bg-white p-2">
          <img src={shown.url} alt={`Recibo de ${doc.beneficiaryName}`} className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <div className="grid h-[30vh] place-items-center p-6 text-center text-[13px] text-graphite">
          Este formato não se abre no navegador. Descarregue o ficheiro para o ver.
        </div>
      )}
      <p className="flex items-center gap-1.5 border-t border-line px-3 py-2 text-[12px] text-muted">
        <FileText className="size-3.5" /> {doc.fileName} · enviado {dateTime(doc.uploadedAt)}
        {shown && !shown.real && ' · exemplo da demonstração (sem ficheiro carregado)'}
      </p>
    </div>
  )
}

export function ReceiptReview({
  payout: p,
  onClose,
  onOk,
  onReject,
  busy,
}: {
  payout: PayoutRequest | null
  onClose: () => void
  onOk?: () => void
  onReject?: (note: string) => void
  busy?: boolean
}) {
  const [note, setNote] = useState('')
  const [refusing, setRefusing] = useState(false)
  const close = () => {
    setNote('')
    setRefusing(false)
    onClose()
  }
  const doc = p?.invoice ? docOf(p) : null
  const download = doc && (
    <Button variant="secondary" icon={<Download className="size-4" />} onClick={() => void downloadReceipt(doc)}>
      Descarregar
    </Button>
  )
  return (
    <Modal
      open={!!p}
      onClose={close}
      wide
      title={p ? `${p.invoice?.docType === 'RECIBO_VERDE' ? 'Recibo verde' : 'Fatura-recibo'} de ${p.beneficiaryName}` : ''}
      subtitle={p?.campaignTitle}
      footer={
        !onOk || !onReject ? (
          <>
            {download}
            <Button onClick={close}>Fechar</Button>
          </>
        ) : refusing ? (
          <>
            <Button variant="secondary" onClick={() => setRefusing(false)}>
              Voltar
            </Button>
            <Button variant="danger" disabled={note.trim().length < 3} loading={busy} onClick={() => onReject(note)}>
              Recusar recibo
            </Button>
          </>
        ) : (
          <>
            {download}
            <Button variant="danger" onClick={() => setRefusing(true)}>
              Recusar
            </Button>
            <Button icon={<CircleCheck className="size-4" />} loading={busy} onClick={onOk}>
              Documento OK
            </Button>
          </>
        )
      }
    >
      {p && (
        <div className="space-y-4">
          {doc ? <ReceiptPreview doc={doc} /> : <Notice tone="neutral">Ainda sem documento.</Notice>}
          <dl className="grid gap-2 text-[13px] sm:grid-cols-3">
            <div>
              <dt className="text-[12px] font-semibold text-muted">Valor a pagar</dt>
              <dd className="tabular text-lg font-bold text-navy">{money(p.amount + p.vatAmount)}</dd>
              <dd className="text-[12px] text-muted">{p.vatAmount ? `${money(p.amount)} + IVA ${money(p.vatAmount)}` : 'Isento de IVA'}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-semibold text-muted">IBAN</dt>
              <dd className="tabular break-all text-navy">{formatIban(p.iban)}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-semibold text-muted">Estado</dt>
              <dd>
                <StatusBadge map={PAYOUT_STATUS} value={p.status} />
              </dd>
            </div>
          </dl>
          {refusing && (
            <Field label="Motivo da recusa" required>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: o recibo está em nome errado" />
            </Field>
          )}
        </div>
      )}
    </Modal>
  )
}

export const TO_CHECK: PayoutStatus[] = ['INVOICE_UPLOADED', 'REJECTED', 'FAILED']

export function ReceiptsBrowser({
  payouts,
  canDecide,
  onDecide,
  busy,
  title,
  subtitle,
  statusNote,
  campaignFilter = true,
  oneCampaign = false,
}: {
  payouts: PayoutRequest[]
  canDecide?: (p: PayoutRequest) => boolean
  onDecide?: (p: PayoutRequest, ok: boolean, note?: string) => void
  busy?: boolean
  title: string
  subtitle: string
  /** Uma linha por baixo do estado (por exemplo, quem paga). */
  statusNote?: (p: PayoutRequest) => string | null
  /** false quando a página já escolhe a campanha no topo. */
  campaignFilter?: boolean
  /** Dentro de uma campanha: a coluna mostra só a prestação. */
  oneCampaign?: boolean
}) {
  // Os que a pessoa tem de conferir vêm primeiro, do enviado há mais tempo para o mais recente; os recusados ficam no fim.
  const all = payouts
    .filter((p) => p.invoice && TO_CHECK.includes(p.status))
    .sort((a, b) => Number(!!canDecide?.(b)) - Number(!!canDecide?.(a)) || a.invoice!.uploadedAt.localeCompare(b.invoice!.uploadedAt))
  const [campaign, setCampaign] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [viewing, setViewing] = useState<string | null>(null)
  const campaigns = [...new Map(all.map((p) => [p.campaignId, p.campaignTitle])).entries()]
  const shown = all.filter((p) => !campaign || p.campaignId === campaign)
  const allSelected = shown.length > 0 && shown.every((p) => selected.includes(p.id))
  const chosen = all.filter((p) => selected.includes(p.id))
  const view = all.find((p) => p.id === viewing) ?? null
  const decidable = view && canDecide?.(view) && onDecide
  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={subtitle}
        icon={<FileText className="size-4" />}
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={<Download className="size-3.5" />}
            disabled={!chosen.length}
            onClick={() =>
              void downloadReceiptsZip(
                campaign && chosen.every((p) => p.campaignId === campaign) ? `recibos_${chosen[0].campaignTitle}` : 'recibos',
                chosen.map(docOf),
              )
            }
          >
            Descarregar selecionados{chosen.length ? ` (${chosen.length})` : ''}
          </Button>
        }
      />
      {campaignFilter && campaigns.length > 1 && (
        <div className="border-b border-line px-5 py-3">
          <ComboBox
            className="w-full sm:w-80"
            ariaLabel="Campanha"
            value={campaign}
            onChange={setCampaign}
            placeholder="Todas as campanhas"
            options={[{ value: '', label: 'Todas as campanhas' }, ...campaigns.map(([value, label]) => ({ value, label }))]}
          />
        </div>
      )}
      {shown.length ? (
        <Table>
          <thead>
            <tr>
              <Th className="w-8">
                <input
                  type="checkbox"
                  aria-label="Selecionar todos"
                  className="size-4 accent-[#0876f3]"
                  checked={allSelected}
                  onChange={() =>
                    setSelected(allSelected ? selected.filter((id) => !shown.some((p) => p.id === id)) : [...new Set([...selected, ...shown.map((p) => p.id)])])
                  }
                />
              </Th>
              <Th>Quem enviou</Th>
              {!oneCampaign && <Th>Campanha</Th>}
              <Th>Documento</Th>
              <Th className="text-right">Valor</Th>
              <Th>Estado</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <Td>
                  <input
                    type="checkbox"
                    aria-label={`Selecionar o recibo de ${p.beneficiaryName}`}
                    className="size-4 accent-[#0876f3]"
                    checked={selected.includes(p.id)}
                    onChange={() => setSelected(selected.includes(p.id) ? selected.filter((x) => x !== p.id) : [...selected, p.id])}
                  />
                </Td>
                <Td className="font-semibold">
                  {p.beneficiaryName}
                  <span className="block text-[12px] font-normal text-muted">{ORG_TYPE[p.beneficiaryType]}</span>
                </Td>
                {/* Dentro de uma campanha, a prestação vai com o documento: a tabela cabe no ecrã. */}
                {!oneCampaign && (
                  <Td className="text-[13px]">
                    {p.campaignTitle}
                    <span className="block text-[12px] text-muted">Prestação {p.installment}</span>
                  </Td>
                )}
                <Td className="text-[13px]">
                  {p.invoice!.docType === 'RECIBO_VERDE' ? 'Recibo verde' : 'Fatura-recibo'}
                  {oneCampaign && <span className="block text-[12px] text-graphite">Prestação {p.installment}</span>}
                  <span className="block text-[12px] text-muted">{dateTime(p.invoice!.uploadedAt)}</span>
                </Td>
                <Td className="tabular text-right font-semibold">{money(p.invoice!.amount)}</Td>
                <Td>
                  <StatusBadge map={PAYOUT_STATUS} value={p.status} />
                  {p.status !== 'INVOICE_UPLOADED' && <span className="mt-1 block text-[11px] text-muted">À espera de um recibo novo</span>}
                  {statusNote?.(p) && <span className="mt-1 block text-[11px] text-muted">{statusNote(p)}</span>}
                </Td>
                <Td className="text-right">
                  <Button size="sm" variant={canDecide?.(p) ? 'primary' : 'ghost'} icon={<Eye className="size-3.5" />} onClick={() => setViewing(p.id)}>
                    {canDecide?.(p) ? 'Conferir' : 'Ver'}
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <Empty title="Nada por conferir">
          Os recibos aparecem aqui quando os participantes enviam a fatura-recibo ou o recibo verde. Os conferidos estão em A pagar; os pagos, em Pagos.
        </Empty>
      )}
      <ReceiptReview
        key={view?.id ?? 'none'}
        payout={view}
        busy={busy}
        onClose={() => setViewing(null)}
        onOk={
          decidable
            ? () => {
                onDecide!(view!, true)
                setViewing(null)
              }
            : undefined
        }
        onReject={
          decidable
            ? (note) => {
                onDecide!(view!, false, note)
                setViewing(null)
              }
            : undefined
        }
      />
    </Card>
  )
}

export function ReceiptsCard({ campaignTitle, receipts, allLink }: { campaignTitle: string; receipts: CampaignReceipt[]; allLink?: React.ReactNode }) {
  const [viewing, setViewing] = useState<CampaignReceipt | null>(null)
  return (
    <Card className="mb-5">
      <CardHeader
        title="Faturas-recibo e recibos verdes"
        subtitle="Os documentos enviados pelos participantes desta campanha."
        icon={<FileText className="size-4" />}
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {allLink}
            <Button
              size="sm"
              variant="secondary"
              icon={<Download className="size-3.5" />}
              disabled={!receipts.length}
              onClick={() => downloadReceipts(campaignTitle, receipts)}
            >
              Descarregar todos (ZIP)
            </Button>
          </span>
        }
      />
      {receipts.length ? (
        <ul className="divide-y divide-line">
          {receipts.map((r) => (
            <li key={r.payoutId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
              <span className="min-w-0">
                <span className="block font-semibold text-navy">{r.beneficiaryName}</span>
                <span className="text-[12px] text-muted">
                  {r.fileName} · {dateTime(r.uploadedAt)}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="tabular font-semibold">{money(r.amount)}</span>
                <StatusBadge map={PAYOUT_STATUS} value={r.status} />
                <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setViewing(r)}>
                  Ver
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Ainda sem recibos">Aparecem aqui quando os participantes enviarem a fatura-recibo ou o recibo verde.</Empty>
      )}
      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        wide
        title={viewing ? `Recibo de ${viewing.beneficiaryName}` : ''}
        subtitle={campaignTitle}
        footer={<Button onClick={() => setViewing(null)}>Fechar</Button>}
      >
        {viewing && <ReceiptPreview doc={{ ...viewing, campaignTitle }} />}
      </Modal>
    </Card>
  )
}
