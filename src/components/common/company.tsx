import { DocumentsPanel } from '@/components/common/participation'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CompanyDataInput, Organization } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import { Button, Card, CardBody, CardHeader, Field, Input, Loading } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { Building2 } from 'lucide-react'
import { useState } from 'react'

export function CompanyForm({ org }: { org: Organization }) {
  const [f, setF] = useState<CompanyDataInput>({
    name: org.name,
    email: org.email,
    address: org.address,
    postalCode: org.postalCode ?? '',
    managerName: org.managerName,
    managerEmail: org.managerEmail,
    managerPhone: org.managerPhone,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.updateMyOrg({ company: f }), {
    success: 'Dados da empresa guardados',
    invalidate: [qk.myOrg, qk.me],
    onSuccess: () => setErrors({}),
  })
  const bind = (k: keyof CompanyDataInput) => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value })),
  })
  return (
    <Card>
      <CardHeader title="Dados da empresa" icon={<Building2 className="size-4" />} />
      <CardBody>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome da empresa" error={errors.name} required>
            <Input {...bind('name')} />
          </Field>
          <Field label="NIF">
            <Input value={org.nif} disabled />
          </Field>
          <Field label="E-mail" error={errors.email} required>
            <Input type="email" {...bind('email')} />
          </Field>
          <Field label="Morada" error={errors.address} required>
            <Input {...bind('address')} />
          </Field>
          <PostalCodeField
            label="Código postal"
            value={f.postalCode}
            onChange={(postalCode) => setF((x) => ({ ...x, postalCode }))}
            error={errors.postalCode}
            required
          />
          <Field label="Nome do responsável (gerente)" error={errors.managerName} className="sm:col-span-2" required>
            <Input {...bind('managerName')} />
          </Field>
          <Field label="E-mail do responsável" error={errors.managerEmail} required>
            <Input type="email" {...bind('managerEmail')} />
          </Field>
          <PhoneField
            label="Contacto do responsável"
            value={f.managerPhone}
            onChange={(managerPhone) => setF((x) => ({ ...x, managerPhone }))}
            error={errors.managerPhone}
            required
          />
        </div>
        <Button
          className="mt-4"
          loading={save.isPending}
          onClick={() => save.mutate(undefined, { onError: (e) => e instanceof ApiError && setErrors(e.fieldErrors) })}
        >
          Guardar dados
        </Button>
      </CardBody>
    </Card>
  )
}

export function CompanyDataCard() {
  const { data: org } = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  if (!org) return <Loading />
  return <CompanyForm key={org.id} org={org} />
}

export function CompanyDocumentsCard() {
  const { data: me } = useMe()
  const docs = useQuery({ queryKey: qk.documents(me?.orgId), queryFn: () => endpoints.documents(me!.orgId), enabled: !!me, refetchInterval: 4000 })
  if (!me) return null
  return (
    <Card>
      <CardHeader title="Documentos da empresa" subtitle="A Via Media cruza a identificação do gerente com a certidão permanente para ativar a conta." />
      <CardBody className="py-1">
        <DocumentsPanel ownerType="ORGANIZATION" ownerId={me.orgId} kinds={['CERTIDAO_PERMANENTE', 'ID_GERENTE']} docs={docs.data ?? []} />
      </CardBody>
    </Card>
  )
}
