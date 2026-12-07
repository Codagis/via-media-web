import { CompanyDataCard, CompanyDocumentsCard } from '@/components/common/company'
import { IbanCard } from '@/components/common/payments'
import type { WhiteLabel } from '@/shared/api/types'
import { logoFromFile } from '@/shared/lib/image'
import { toast } from '@/shared/ui/feedback'
import { BrandLogo, Button, Card, CardBody, CardHeader, Field, Input, PageHeader } from '@/shared/ui/kit'
import { Palette } from 'lucide-react'
import { DEFAULT_LABEL, useCompanyPage, useWhiteLabelCard } from './container'
import './style.css'

export default function CompanyPage() {
  const { org, me } = useCompanyPage()
  return (
    <>
      <PageHeader
        title="Dados da empresa"
        subtitle={
          me?.directBrand
            ? 'Os dados da sua marca e o IBAN validado.'
            : 'Os seus dados, a morada e o IBAN aparecem às marcas clientes, para saberem para onde transferir.'
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <CompanyDataCard />
          <IbanCard />
        </div>
        <div className="space-y-5">
          <CompanyDocumentsCard />
          {org && <WhiteLabelCard key={org.id} initial={org.whiteLabel ?? null} />}
        </div>
      </div>
    </>
  )
}

function WhiteLabelCard({ initial }: { initial: WhiteLabel | null }) {
  const { f, setF, save } = useWhiteLabelCard({ initial })
  return (
    <Card>
      <CardHeader
        title="Marca branca"
        subtitle="Use o seu logo e as suas cores. As marcas clientes veem a plataforma com a sua imagem."
        icon={<Palette className="size-4" />}
      />
      <CardBody className="space-y-4">
        <div className="flex items-center gap-3">
          <BrandLogo src={f.logoUrl} name="Logo" className="size-14" />
          <Input
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                const logoUrl = await logoFromFile(file)
                setF((x) => ({ ...x, logoUrl }))
              } catch (err) {
                toast.fromError(err)
              }
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Cor primária" hint="Botões e destaques">
            <Input type="color" value={f.primaryColor} onChange={(e) => setF((x) => ({ ...x, primaryColor: e.target.value }))} className="h-10 p-1" />
          </Field>
          <Field label="Cor secundária" hint="Barra lateral e títulos">
            <Input type="color" value={f.secondaryColor} onChange={(e) => setF((x) => ({ ...x, secondaryColor: e.target.value }))} className="h-10 p-1" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button loading={save.isPending} onClick={() => save.mutate(f)}>
            Aplicar marca branca
          </Button>
          {initial && (
            <Button
              variant="secondary"
              onClick={() => {
                setF(DEFAULT_LABEL)
                save.mutate(null)
              }}
            >
              Voltar à imagem da Via Media
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  )
}
