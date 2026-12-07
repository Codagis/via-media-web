import { applicationText, campaignName, CATEGORY, date, dateTime, money, monthlyAmount, num } from '@/shared/lib/format'
import { Button, Card, ErrorBox, Loading, Logo, PageHeader } from '@/shared/ui/kit'
import { Printer } from 'lucide-react'
import { useReportPage } from './container'
import './style.css'

export default function ReportPage({ brand = false }: { brand?: boolean }) {
  const { id, r, isLoading, error } = useReportPage()
  if (isLoading) return <Loading />
  if (error) return <ErrorBox error={error} />
  const c = r!.campaign
  const byKm = [...r!.vehicles].sort((a, b) => b.km - a.km)
  const maxKm = byKm[0]?.km || 1
  return (
    <>
      <div className="no-print">
        <PageHeader
          back={`${brand ? '/brand' : '/agency'}/campaigns/${id}`}
          title="Relatório da campanha"
          subtitle={
            brand
              ? 'Use “Guardar como PDF” na janela de impressão para guardar uma cópia.'
              : 'Use “Guardar como PDF” na janela de impressão para enviar ao cliente.'
          }
          actions={
            <Button icon={<Printer className="size-4" />} onClick={() => window.print()}>
              Imprimir / PDF
            </Button>
          }
        />
      </div>
      <Card className="print-page mx-auto max-w-[860px] p-10">
        <header className="flex items-start justify-between gap-6 border-b border-line pb-6">
          <div>
            <p className="text-[11px] font-bold tracking-[0.14em] text-electric uppercase">Relatório final de campanha</p>
            <h1 className="mt-1 text-[28px] leading-tight font-bold">{campaignName(c)}</h1>
            <p className="mt-1 text-sm text-muted">
              {c.agencyName} · {date(c.startsOn)} → {date(c.endsOn)}
            </p>
          </div>
          <Logo className="h-9 w-auto" />
        </header>

        <section className="avoid-break grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line my-6 sm:grid-cols-4">
          {[
            ['Veículos', num(r!.vehicles.length)],
            ['Quilómetros', r!.kmTracking === false ? '—' : num(r!.kmTotal)],
            ['Dias de campanha', num(Math.max(1, Math.round((Date.parse(c.endsOn) - Date.parse(c.startsOn)) / 86_400_000) + 1))],
            ['Km por veículo', r!.kmTracking === false ? '—' : num(r!.vehicles.length ? r!.kmTotal / r!.vehicles.length : 0)],
          ].map(([k, v]) => (
            <div key={k} className="bg-white p-4">
              <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{k}</div>
              <div className="tabular mt-1 text-2xl font-bold">{v}</div>
            </div>
          ))}
        </section>

        <section className="avoid-break mb-6 grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="mb-2 text-sm font-bold">Campanha</h2>
            <dl className="space-y-1 text-[13px]">
              <div>Categorias: {c.categories.map((k) => CATEGORY[k].label).join(', ')}</div>
              <div>Zona: {c.targetZone}</div>
              <div>Aplicação: {applicationText(c)}</div>
              {!brand && <div>Valor por mês em cada veículo: {money(monthlyAmount(c))} + IVA</div>}
              {!brand && (
                <div>
                  Contrato: v{c.snapshot?.version} · SHA-256 {c.snapshot?.sha256.slice(0, 16)}…
                </div>
              )}
            </dl>
          </div>
          {r!.kmTracking !== false && (
            <div>
              <h2 className="mb-2 text-sm font-bold">Quilometragem por matrícula</h2>
              <ul className="space-y-1.5 text-[13px]">
                {byKm.slice(0, 8).map((x) => (
                  <li key={x.ref} className="flex items-center gap-2">
                    <span className="w-24 truncate font-semibold">{x.plate}</span>
                    <span className="h-1.5 flex-1 rounded-full bg-navy/5">
                      <span className="block h-1.5 rounded-full bg-electric" style={{ width: `${(x.km / maxKm) * 100}%` }} />
                    </span>
                    <span className="tabular w-16 text-right text-muted">{num(x.km)} km</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-bold">Veículos participantes</h2>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11px] tracking-wide text-muted uppercase">
                <th className="py-2">ID</th>
                <th>Matrícula</th>
                <th>Categoria</th>
                <th>Instalação</th>
                <th>Remoção</th>
                <th className="text-right">Km</th>
              </tr>
            </thead>
            <tbody>
              {r!.vehicles.map((v) => (
                <tr key={v.ref} className="border-b border-line/60">
                  <td className="py-2 font-mono text-[12px]">{v.ref}</td>
                  <td className="font-semibold">{v.plate}</td>
                  <td>{CATEGORY[v.category].label}</td>
                  <td>{dateTime(v.installedAt)}</td>
                  <td>{v.removedAt ? dateTime(v.removedAt) : '—'}</td>
                  <td className="tabular text-right">{r!.kmTracking === false ? '—' : num(v.km)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="mt-10 flex items-center justify-between border-t border-line pt-4 text-[11px] text-muted">
          <span>Gerado em {dateTime(r!.generatedAt)}.</span>
          <span className="font-semibold text-navy">Via Media · Publicidade em movimento.</span>
        </footer>
      </Card>
    </>
  )
}
