import type { AccountDocument, AccountDocumentKind, Company, CompanyDataInput } from '@/shared/api/types'
import { z } from 'zod'
import { isEmail, isPostalCode, isValidIban, phoneParts, phoneProblem } from './fields'

const text = (max: number, empty: string, long: string) => z.string().trim().min(1, empty).max(max, long)

const email = (empty: string) => text(254, empty, 'E-mail demasiado longo.').refine((v) => !v || isEmail(v), 'E-mail inválido.')

/** Dados da empresa (T-01.05): as mesmas regras e mensagens do `CompanyDataRequest` da API. */
export const companySchema = z.object({
  name: text(200, 'Indique o nome da empresa.', 'O nome tem no máximo 200 caracteres.'),
  email: email('Indique o e-mail da empresa.'),
  address: text(300, 'Indique a morada.', 'A morada tem no máximo 300 caracteres.'),
  postalCode: z
    .string()
    .trim()
    .min(1, 'Indique o código postal.')
    .refine((v) => !v || isPostalCode(v), 'Use o formato 1234-567.'),
  district: text(60, 'Indique o distrito.', 'O distrito tem no máximo 60 caracteres.'),
  municipality: text(80, 'Indique o concelho.', 'O concelho tem no máximo 80 caracteres.'),
  managerName: text(150, 'Indique o nome do responsável.', 'O nome tem no máximo 150 caracteres.'),
  managerEmail: email('Indique o e-mail do responsável.'),
  managerPhone: z
    .string()
    .trim()
    .superRefine((v, ctx) => {
      const message = phoneParts(v).national ? phoneProblem(v) : 'Indique o telefone.'
      if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message })
    }),
})

/** O que a API ainda não tem da empresa vem `null`: no formulário fica vazio, por preencher. */
export const companyForm = (c: Company): CompanyDataInput => ({
  name: c.name,
  email: c.email,
  address: c.address ?? '',
  postalCode: c.postalCode ?? '',
  district: c.district ?? '',
  municipality: c.municipality ?? '',
  managerName: c.managerName ?? '',
  managerEmail: c.managerEmail ?? '',
  managerPhone: c.managerPhone ?? '',
})

/** Pedido de IBAN novo: `proof` é o nome do ficheiro anexado no campo. */
export const ibanSchema = z.object({
  iban: z
    .string()
    .trim()
    .min(1, 'Indique o IBAN.')
    .refine((v) => !v || isValidIban(v), 'IBAN inválido: confira as letras e os algarismos.'),
  proof: z.string().min(1, 'Anexe o comprovativo bancário.'),
})

export type IbanForm = z.infer<typeof ibanSchema>

/** O documento atual de cada tipo: o último que foi enviado. */
export const currentDocument = (docs: AccountDocument[], ownerId: string, kind: AccountDocumentKind): AccountDocument | undefined =>
  docs.filter((d) => d.ownerId === ownerId && d.kind === kind).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0]

/** Enquanto um documento está por validar, a API recusa outro do mesmo tipo (`409`). */
export const canSendDocument = (d: AccountDocument | undefined) => !d || d.status === 'APPROVED' || d.status === 'REJECTED'
