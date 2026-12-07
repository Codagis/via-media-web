import type { PaymentBatch } from '@/shared/api/types'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

/** Caracteres aceites pelo SEPA (conjunto latino básico). */
const sepaText = (s: string, max: number) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

const amt = (n: number) => n.toFixed(2)

/** Ficheiro de transferências em lote SEPA Credit Transfer (pain.001.001.03) para importar no homebanking. */
export function toSepaXml(batch: PaymentBatch, debtor: { name: string; iban: string; bic?: string }, executionDate: string): string {
  const tx = batch.items
    .map(
      (it, i) => `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${esc(`${batch.reference}-${String(i + 1).padStart(3, '0')}`)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${amt(it.amount)}</InstdAmt></Amt>
        <Cdtr><Nm>${esc(sepaText(it.beneficiaryName, 70))}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${it.iban.replace(/\s+/g, '')}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${esc(sepaText(`Via Media ${it.campaignTitle}`, 140))}</Ustrd></RmtInf>
      </CdtTrfTxInf>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${esc(batch.reference)}</MsgId>
      <CreDtTm>${new Date(batch.createdAt).toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${batch.items.length}</NbOfTxs>
      <CtrlSum>${amt(batch.total)}</CtrlSum>
      <InitgPty><Nm>${esc(sepaText(debtor.name, 70))}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${esc(batch.reference)}-1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${batch.items.length}</NbOfTxs>
      <CtrlSum>${amt(batch.total)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>
      <ReqdExctnDt>${executionDate}</ReqdExctnDt>
      <Dbtr><Nm>${esc(sepaText(debtor.name, 70))}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${debtor.iban.replace(/\s+/g, '')}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId>${debtor.bic ? `<BIC>${debtor.bic}</BIC>` : '<Othr><Id>NOTPROVIDED</Id></Othr>'}</FinInstnId></DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>
${tx}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`
}

/** Relatório CSV do lote (separador ; e vírgula decimal, como o Excel em pt-PT). */
export function toCsv(batch: PaymentBatch): string {
  const head = 'Referência;Beneficiário;IBAN;Valor (EUR);Campanha'
  const rows = batch.items.map((it, i) =>
    [
      `${batch.reference}-${String(i + 1).padStart(3, '0')}`,
      `"${it.beneficiaryName.replace(/"/g, '""')}"`,
      it.iban.replace(/\s+/g, ''),
      amt(it.amount).replace('.', ','),
      `"${it.campaignTitle.replace(/"/g, '""')}"`,
    ].join(';'),
  )
  return '﻿' + [head, ...rows, `;;TOTAL;${amt(batch.total).replace('.', ',')};`].join('\r\n')
}
