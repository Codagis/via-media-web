import { DocumentsPanel } from '@/components/common/participation'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { Company, CompanyDataInput } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { companyForm, companySchema, ibanSchema, type IbanForm } from '@/shared/lib/company'
import { uploadIdFor } from '@/shared/lib/fileStore'
import { dateTime } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { DistrictMunicipalityFields, IbanField, PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import { Button, Card, CardBody, CardHeader, ErrorBox, Field, FileField, Input, Loading, Modal, Notice } from '@/shared/ui/kit'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Building2, Landmark, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'

const useCompany = () => useQuery({ queryKey: qk.company, queryFn: endpoints.company })

function RetryCard({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Card className="space-y-3 p-5">
      <ErrorBox error={error} />
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Tentar de novo
      </Button>
    </Card>
  )
}

export function CompanyForm({ company }: { company: Company }) {
  const form = useForm<CompanyDataInput>({ resolver: zodResolver(companySchema), defaultValues: companyForm(company) })
  const { control, register, setError, setValue, watch } = form
  const errors = form.formState.errors
  const save = useAction((body: CompanyDataInput) => endpoints.updateCompany(body), {
    success: 'Dados da empresa guardados',
    invalidate: [qk.company, qk.myOrg, qk.me],
    onSuccess: (saved) => form.reset(companyForm(saved)),
  })
  const submit = form.handleSubmit((body) => {
    if (save.isPending) return
    save.mutate(body, {
      onError: (e) => {
        if (!(e instanceof ApiError)) return
        for (const [field, message] of Object.entries(e.fieldErrors)) if (field in companySchema.shape) setError(field as keyof CompanyDataInput, { message })
      },
    })
  })
  const input = (k: keyof CompanyDataInput) => ({ ...register(k), 'aria-invalid': !!errors[k] })
  return (
    <Card>
      <CardHeader title="Dados da empresa" icon={<Building2 className="size-4" />} />
      <CardBody>
        <form noValidate onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome da empresa" error={errors.name?.message} required>
              <Input {...input('name')} />
            </Field>
            <Field label="NIF" hint="Para o mudar, fale com a Via Media.">
              <Input value={company.taxNumber} disabled />
            </Field>
            <Field label="E-mail" error={errors.email?.message} className="sm:col-span-2" required>
              <Input type="email" {...input('email')} />
            </Field>
            <Field label="Morada" error={errors.address?.message} required>
              <Input {...input('address')} />
            </Field>
            <Controller
              control={control}
              name="postalCode"
              render={({ field }) => (
                <PostalCodeField label="Código postal" value={field.value} onChange={field.onChange} error={errors.postalCode?.message} required />
              )}
            />
            <DistrictMunicipalityFields
              district={watch('district')}
              municipality={watch('municipality')}
              onChange={(district, municipality) => {
                const options = { shouldDirty: true, shouldValidate: form.formState.isSubmitted }
                setValue('district', district, options)
                setValue('municipality', municipality, options)
              }}
              errors={{ district: errors.district?.message, municipality: errors.municipality?.message }}
              required
            />
            <Field label="Nome do responsável (gerente)" error={errors.managerName?.message} className="sm:col-span-2" required>
              <Input {...input('managerName')} />
            </Field>
            <Field label="E-mail do responsável" error={errors.managerEmail?.message} required>
              <Input type="email" {...input('managerEmail')} />
            </Field>
            <Controller
              control={control}
              name="managerPhone"
              render={({ field }) => (
                <PhoneField label="Contacto do responsável" value={field.value} onChange={field.onChange} error={errors.managerPhone?.message} required />
              )}
            />
          </div>
          <Button type="submit" className="mt-4" loading={save.isPending}>
            Guardar dados
          </Button>
        </form>
      </CardBody>
    </Card>
  )
}

export function CompanyDataCard() {
  const company = useCompany()
  if (company.data) return <CompanyForm key={company.data.id} company={company.data} />
  if (company.isError) return <RetryCard error={company.error} onRetry={() => void company.refetch()} />
  return <Loading />
}

/** IBAN da frota: o validado, o pedido em curso e o motivo da última recusa. A agência e a marca não têm IBAN na API. */
export function CompanyIbanCard() {
  const { data: c } = useCompany()
  const [open, setOpen] = useState(false)
  // Sem dados, o cartão «Dados da empresa» já mostra o carregamento e o erro do mesmo pedido.
  if (!c) return null
  const request = c.ibanRequest
  return (
    <Card>
      <CardHeader title="Dados bancários" subtitle="O IBAN onde a empresa recebe os pagamentos." icon={<Landmark className="size-4" />} />
      <CardBody className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-muted">IBAN validado</p>
            <p className="tabular text-[15px] font-semibold text-navy">{c.iban ?? 'Ainda sem IBAN validado'}</p>
          </div>
          {request?.status !== 'PENDING' && (
            <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setOpen(true)}>
              {c.iban ? 'Alterar' : 'Indicar'}
            </Button>
          )}
        </div>
        {request?.status === 'PENDING' && (
          <Notice tone="amber" title={`${request.iban}: à espera de validação`}>
            Pedido em {dateTime(request.requestedAt)}.{' '}
            {c.iban ? 'Até a Via Media o validar, os pagamentos seguem para o IBAN validado.' : 'Até a Via Media o validar, os pagamentos ficam retidos.'}
          </Notice>
        )}
        {request?.status === 'REJECTED' && (
          <Notice tone="red" title={`${request.iban}: recusado`}>
            {request.note} Envie o IBAN e o comprovativo de novo.
          </Notice>
        )}
      </CardBody>
      {open && <IbanModal title={c.iban ? 'Alterar IBAN' : 'Indicar IBAN'} onClose={() => setOpen(false)} />}
    </Card>
  )
}

function IbanModal({ title, onClose }: { title: string; onClose: () => void }) {
  const form = useForm<IbanForm>({ resolver: zodResolver(ibanSchema), defaultValues: { iban: '', proof: '' } })
  const errors = form.formState.errors
  const save = useAction((f: IbanForm) => endpoints.requestCompanyIban(f.iban, uploadIdFor(f.proof) ?? ''), {
    success: 'IBAN enviado: a Via Media vai conferir o comprovativo',
    invalidate: [qk.company, qk.myOrg, qk.accountStatus],
    onSuccess: onClose,
  })
  const submit = form.handleSubmit((f) => {
    if (save.isPending) return
    save.mutate(f, {
      onError: (e) => {
        if (!(e instanceof ApiError)) return
        if (e.fieldErrors.iban) form.setError('iban', { message: e.fieldErrors.iban })
        if (e.fieldErrors.proofFileId) form.setError('proof', { message: e.fieldErrors.proofFileId })
      },
    })
  })
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <Button loading={save.isPending} onClick={() => void submit()}>
          Enviar para validação
        </Button>
      }
    >
      <form noValidate onSubmit={submit} className="space-y-4">
        <Controller
          control={form.control}
          name="iban"
          render={({ field }) => <IbanField label="IBAN" value={field.value} onChange={field.onChange} error={errors.iban?.message} required />}
        />
        <Controller
          control={form.control}
          name="proof"
          render={({ field }) => (
            <FileField
              label="Comprovativo bancário"
              hint="O titular da conta tem de ser a própria empresa."
              value={field.value}
              onChange={field.onChange}
              error={errors.proof?.message}
              required
            />
          )}
        />
        <Notice tone="neutral">O IBAN novo só vale depois de a Via Media conferir o comprovativo.</Notice>
      </form>
    </Modal>
  )
}

export function CompanyDocumentsCard() {
  const { data: me } = useMe()
  const docs = useQuery({
    queryKey: qk.documents(me?.orgId),
    queryFn: () => endpoints.documents(me!.orgId),
    enabled: !!me,
    refetchInterval: 15_000,
  })
  if (!me || (!docs.data && !docs.isError)) return <Loading />
  if (!docs.data) return <RetryCard error={docs.error} onRetry={() => void docs.refetch()} />
  return (
    <Card>
      <CardHeader title="Documentos da empresa" subtitle="A Via Media cruza a identificação do gerente com a certidão permanente para ativar a conta." />
      <CardBody className="py-1">
        <DocumentsPanel ownerId={me.orgId} kinds={['COMPANY_CERTIFICATE', 'MANAGER_ID']} docs={docs.data} />
      </CardBody>
    </Card>
  )
}
