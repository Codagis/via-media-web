import { ApiError } from '@/shared/api/client'
import type { DamagePolicy, InstallDefaults } from '@/shared/api/types'
import { DAMAGE_POLICY, DEFAULT_INSTALL_DEFAULTS } from '@/shared/lib/format'
import { ComboBox } from '@/shared/ui/inputs'
import { Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Loading, Notice, PageHeader, Textarea } from '@/shared/ui/kit'
import { useSettingsForm, useSettingsPage } from './container'
import './style.css'

export default function SettingsPage() {
  const { org, isLoading } = useSettingsPage()
  if (isLoading || !org) return <Loading />
  return <SettingsForm key={org.id} initial={org.installDefaults ?? DEFAULT_INSTALL_DEFAULTS} />
}

function SettingsForm({ initial }: { initial: InstallDefaults }) {
  const { f, setF, claimError, setClaimError, save } = useSettingsForm({ initial })
  return (
    <>
      <PageHeader
        title="Padrões da empresa"
        subtitle="Definidos uma vez e aplicados a todas as campanhas. Só mudam campanhas ainda em rascunho: as publicadas ficam com os termos congelados."
      />
      <div className="max-w-2xl space-y-5">
        <Card>
          <CardHeader title="Remoção do vinil" />
          <CardBody className="space-y-4">
            <Checkbox
              checked={f.doesRemoval}
              onChange={(doesRemoval) => setF((x) => ({ ...x, doesRemoval }))}
              label="A empresa costuma fazer a remoção"
              description="É como a caixa começa ao criar cada campanha: em cada uma pode marcar ou desmarcar."
            />
            {f.doesRemoval && (
              <>
                <Field label="Condições da remoção">
                  <Textarea
                    value={f.removalConditions}
                    onChange={(e) => setF((x) => ({ ...x, removalConditions: e.target.value }))}
                    placeholder="Ex.: remoção na oficina, com marcação até 5 dias depois do fim da campanha."
                  />
                </Field>
                <Field label="Prazo de reclamação (opcional)" hint="Em dias, depois da remoção. Vazio: sem prazo de reclamação." error={claimError}>
                  <Input type="number" min={1} value={f.claimDays} onChange={(e) => setF((x) => ({ ...x, claimDays: e.target.value }))} />
                </Field>
              </>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Confirmação e no-show" subtitle="Igual em todas as campanhas." />
          <CardBody className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-graphite">
              <li>
                <strong>72 h antes</strong> da instalação, cada motorista independente confirma. Os carros de frota já ficam confirmados quando o gestor os
                envia para a campanha.
              </li>
              <li>
                <strong>48 h antes</strong>, quem não confirmou perde a vaga, que volta sozinha à lista dos participantes.
              </li>
              <li>
                <strong>24 h antes</strong>, as inscrições fecham e chega o lembrete do local, da data e da hora.
              </li>
            </ul>
            <Notice tone="neutral">O no-show é marcado pelo instalador, quando o carro não aparece na instalação.</Notice>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Viaturas com dano" />
          <CardBody className="space-y-3">
            <Field label="Se a área de aplicação tiver dano">
              <ComboBox
                allowEmpty={false}
                value={f.damagePolicy}
                onChange={(v) => setF((x) => ({ ...x, damagePolicy: v as DamagePolicy }))}
                options={Object.entries(DAMAGE_POLICY).map(([value, v]) => ({ value, label: v.label }))}
              />
            </Field>
            <Notice tone="neutral">{DAMAGE_POLICY[f.damagePolicy].rule}</Notice>
          </CardBody>
        </Card>
        <Button
          loading={save.isPending}
          onClick={() => save.mutate(undefined, { onError: (e) => e instanceof ApiError && setClaimError(e.fieldErrors.claimDays) })}
        >
          Guardar padrões
        </Button>
      </div>
    </>
  )
}
