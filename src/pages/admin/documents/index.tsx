import { FilePreview } from '@/components/common/filePreview'
import { FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import type { DocumentKind, PlatformDocument } from '@/shared/api/types'
import { dateTime, DOC_KIND, DOC_STATUS } from '@/shared/lib/format'
import { Button, Card, Empty, Field, Loading, Modal, Notice, PageHeader, StatusBadge, Table, Tabs, Td, Textarea, Th } from '@/shared/ui/kit'
import { CircleCheck, Eye, FileSearch, X } from 'lucide-react'
import { decidable, OWNER, TABS, useApproveManyModal, useDocumentsPage, useRejectModal, useViewModal, type Tab } from './container'
import './style.css'

export default function DocumentsPage() {
  const {
    data,
    isLoading,
    focus,
    tab,
    setTab,
    kind,
    setKind,
    search,
    picked,
    setPicked,
    rejecting,
    setRejecting,
    viewing,
    setViewing,
    approvingMany,
    setApprovingMany,
    approve,
  } = useDocumentsPage()
  // Vindo de Validar contas: o documento pedido abre na aba dele, destacado.
  if (isLoading) return <Loading />
  const filtered = data.filter((d) => (!kind || d.kind === kind) && search.match(d.ownerLabel, d.fileName, DOC_KIND[d.kind]))
  const inTab = (d: PlatformDocument, t: Tab) => t === 'all' || TABS[t].statuses.includes(d.status)
  // Os mais recentes primeiro.
  const shown = filtered.filter((d) => inTab(d, tab)).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
  const canPick = shown.filter(decidable)
  const chosen = canPick.filter((d) => picked.includes(d.id))
  const allPicked = canPick.length > 0 && chosen.length === canPick.length
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((k) => k !== id) : [...x, id]))
  return (
    <>
      <PageHeader title="Documentos" subtitle="Os documentos enviados nas contas e nos veículos." />
      <HowItWorks>
        <p>Cada documento novo fica Por rever: abra-o, confira e aprove, ou recuse com o motivo, que segue para quem o enviou.</p>
        <p>Para dar conta de muitos, selecione vários e use Aprovar selecionados.</p>
      </HowItWorks>
      <Tabs
        value={tab}
        onChange={(t) => {
          setTab(t)
          setPicked([])
        }}
        tabs={(Object.keys(TABS) as Tab[]).map((t) => ({ id: t, label: TABS[t].label, count: filtered.filter((d) => inTab(d, t)).length }))}
      />
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Titular, ficheiro ou tipo" />
        <FilterSelect
          label="Tipo de documento"
          all="Todos os tipos"
          value={kind}
          onChange={setKind}
          options={(Object.keys(DOC_KIND) as DocumentKind[]).map((k) => ({ value: k, label: DOC_KIND[k], count: data.filter((d) => d.kind === k).length }))}
        />
      </ListToolbar>
      <Card>
        {canPick.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
            <span className="mr-auto text-[13px] text-graphite">
              {chosen.length ? `${chosen.length} selecionado${chosen.length === 1 ? '' : 's'}` : 'Selecione para aprovar vários de uma vez.'}
            </span>
            <Button size="sm" variant="success" icon={<CircleCheck className="size-3.5" />} disabled={!chosen.length} onClick={() => setApprovingMany(true)}>
              Aprovar selecionados
            </Button>
          </div>
        )}
        {shown.length ? (
          <Table className="[&_table]:min-w-[640px]">
            <thead>
              <tr>
                <Th className="w-8">
                  {canPick.length > 0 && (
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos"
                      className="size-4 accent-[#0876f3]"
                      checked={allPicked}
                      onChange={() => setPicked(allPicked ? [] : canPick.map((d) => d.id))}
                    />
                  )}
                </Th>
                <Th>Documento e titular</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr
                  key={d.id}
                  id={`doc-${d.id}`}
                  className={picked.includes(d.id) ? 'bg-electric-50/50' : d.id === focus ? 'bg-warn-50 shadow-[inset_3px_0_0_var(--color-warn)]' : undefined}
                >
                  <Td>
                    {decidable(d) && (
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${DOC_KIND[d.kind]} de ${d.ownerLabel}`}
                        className="size-4 accent-[#0876f3]"
                        checked={picked.includes(d.id)}
                        onChange={() => toggle(d.id)}
                      />
                    )}
                  </Td>
                  {/* Tudo do documento numa coluna: a lista fica compacta e cabe no ecrã. */}
                  <Td>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-navy">{DOC_KIND[d.kind]}</span>
                      <StatusBadge map={DOC_STATUS} value={d.status} />
                    </span>
                    <span className="block text-[13px] text-graphite">
                      {d.ownerLabel} <span className="text-muted">· {OWNER[d.ownerType]}</span>
                    </span>
                    <span className="block max-w-[220px] truncate text-[12px] text-muted" title={[d.fileName, d.backFileName].filter(Boolean).join(' · ')}>
                      {d.fileName}
                      {d.backFileName ? ' + verso' : ''} · {dateTime(d.uploadedAt)}
                    </span>
                    {d.reviewNote && (
                      <span className="block max-w-[220px] truncate text-[12px] text-muted" title={d.reviewNote}>
                        Nota: {d.reviewNote}
                      </span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1 whitespace-nowrap">
                      <Button size="sm" variant="secondary" icon={<Eye className="size-3.5" />} onClick={() => setViewing(d)}>
                        Ver
                      </Button>
                      {decidable(d) && (
                        <Button size="sm" variant="success" loading={approve.isPending && approve.variables === d.id} onClick={() => approve.mutate(d.id)}>
                          Aprovar
                        </Button>
                      )}
                      {decidable(d) && (
                        <Button size="sm" variant="dangerSoft" onClick={() => setRejecting(d)}>
                          Recusar
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : search.active || kind ? (
          <NoResults
            card={false}
            onClear={() => {
              search.setQ('')
              setKind('')
            }}
          />
        ) : (
          <Empty
            title={tab === 'review' ? 'Nada por rever' : 'Nenhum documento'}
            icon={tab === 'review' ? <CircleCheck className="size-5" /> : <FileSearch className="size-5" />}
          >
            {tab === 'review' ? 'Os documentos novos aparecem aqui para conferir.' : 'Ainda não há documentos neste estado.'}
          </Empty>
        )}
      </Card>
      {viewing && (
        <ViewModal
          key={viewing.id}
          doc={viewing}
          onClose={() => setViewing(null)}
          onApprove={decidable(viewing) ? () => approve.mutate(viewing.id, { onSuccess: () => setViewing(null) }) : undefined}
          approving={approve.isPending && approve.variables === viewing.id}
          onReject={
            decidable(viewing)
              ? () => {
                  setRejecting(viewing)
                  setViewing(null)
                }
              : undefined
          }
        />
      )}
      <RejectModal doc={rejecting} onClose={() => setRejecting(null)} />
      <ApproveManyModal docs={approvingMany ? chosen : []} onClose={() => setApprovingMany(false)} onDone={() => setPicked([])} />
    </>
  )
}

function ViewModal({
  doc: d,
  onClose,
  onApprove,
  onReject,
  approving,
}: {
  doc: PlatformDocument
  onClose: () => void
  onApprove?: () => void
  onReject?: () => void
  approving?: boolean
}) {
  const { side, setSide, back, fileName } = useViewModal({ doc: d })
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`${DOC_KIND[d.kind]} · ${d.ownerLabel}`}
      subtitle={`${OWNER[d.ownerType]} · enviado ${dateTime(d.uploadedAt)}`}
      footer={
        onApprove || onReject ? (
          <>
            {onReject && (
              <Button variant="dangerSoft" icon={<X className="size-4" />} onClick={onReject}>
                Recusar
              </Button>
            )}
            {onApprove && (
              <Button variant="success" icon={<CircleCheck className="size-4" />} loading={approving} onClick={onApprove}>
                Aprovar
              </Button>
            )}
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge map={DOC_STATUS} value={d.status} />
          {d.reviewNote && <span className="text-[12px] text-muted">Nota: {d.reviewNote}</span>}
          {d.backFileName && (
            <Tabs
              value={side}
              onChange={setSide}
              tabs={[
                { id: 'front', label: 'Frente' },
                { id: 'back', label: 'Verso' },
              ]}
            />
          )}
        </div>
        <FilePreview
          fileId={back ? d.backFileId : d.fileId}
          fileName={fileName}
          title={`${DOC_KIND[d.kind]} de ${d.ownerLabel}${d.backFileName ? (back ? ' (verso)' : ' (frente)') : ''}`}
          fallback={[
            `${DOC_KIND[d.kind]}${d.backFileName ? (back ? ' - verso' : ' - frente') : ''}`,
            `Titular: ${d.ownerLabel}`,
            `Ficheiro original: ${fileName}`,
            `Enviado: ${dateTime(d.uploadedAt)}`,
            'Copia de demonstracao gerada pela Via Media.',
          ]}
        />
      </div>
    </Modal>
  )
}

function RejectModal({ doc, onClose }: { doc: PlatformDocument | null; onClose: () => void }) {
  const { note, setNote, close, reject } = useRejectModal({ doc, onClose })
  return (
    <Modal
      open={!!doc}
      onClose={close}
      title="Recusar documento"
      subtitle={doc ? `${DOC_KIND[doc.kind]} · ${doc.ownerLabel}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
          <Button variant="danger" icon={<X className="size-4" />} disabled={!note.trim()} loading={reject.isPending} onClick={() => reject.mutate(undefined)}>
            Recusar
          </Button>
        </>
      }
    >
      <Field label="Motivo" hint="Segue para quem enviou, para corrigir e enviar de novo." required>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  )
}

function ApproveManyModal({ docs, onClose, onDone }: { docs: PlatformDocument[]; onClose: () => void; onDone: () => void }) {
  const { approveAll } = useApproveManyModal({ docs, onClose, onDone })
  return (
    <Modal
      open={docs.length > 0}
      onClose={onClose}
      title={`Aprovar ${docs.length} documento${docs.length === 1 ? '' : 's'}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="success" icon={<CircleCheck className="size-4" />} loading={approveAll.isPending} onClick={() => approveAll.mutate(undefined)}>
            Aprovar
          </Button>
        </>
      }
    >
      <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto rounded-[10px] border border-line text-[13px]">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate font-semibold text-navy">{DOC_KIND[d.kind]}</span>
              <span className="block truncate text-[12px] text-muted">{d.ownerLabel}</span>
            </span>
          </li>
        ))}
      </ul>
      <Notice tone="neutral" className="mt-3">
        Confirme que viu cada documento. Quem enviou é avisado da aprovação.
      </Notice>
    </Modal>
  )
}
