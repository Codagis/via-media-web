import { afterEach, describe, expect, it, vi } from 'vitest'
import { fileNameOf } from './client'
import { contentTypeOf, fileProblem, MAX_FILE_BYTES, uploadFile } from './files'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('formatos aceites', () => {
  it('deduz o tipo pela extensão, também nos HEIC que o browser deixa sem tipo', () => {
    expect(contentTypeOf('Cartão.PDF')).toBe('application/pdf')
    expect(contentTypeOf('foto.jpeg')).toBe('image/jpeg')
    expect(contentTypeOf('IMG_0001.HEIC')).toBe('image/heic')
    expect(contentTypeOf('foto.gif')).toBeNull()
    expect(contentTypeOf('sem-extensao')).toBeNull()
  })

  it('recusa formato, ficheiro vazio e tamanho acima do limite antes de enviar', () => {
    expect(fileProblem({ name: 'a.exe', size: 10 })).toMatch(/Formato não aceite/)
    expect(fileProblem({ name: 'a.pdf', size: 0 })).toBe('O ficheiro está vazio.')
    expect(fileProblem({ name: 'a.pdf', size: MAX_FILE_BYTES + 1 })).toMatch(/20 MB/)
    expect(fileProblem({ name: 'a.pdf', size: MAX_FILE_BYTES })).toBeNull()
  })
})

describe('uploadFile', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('pede o link (que já regista o ficheiro) e envia direto para o storage com os cabeçalhos assinados', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init })
        if (url.endsWith('/files/uploads'))
          return json({
            fileId: 'file-1',
            objectKey: 'u/f.heic',
            visibility: 'PRIVATE',
            method: 'PUT',
            url: 'https://storage.test/put',
            headers: { 'content-type': 'image/heic' },
          })
        return new Response(null, { status: 200 })
      }),
    )
    const file = new File(['abc'], 'IMG.HEIC', { type: '' })
    const uploaded = await uploadFile(file)
    expect(uploaded.id).toBe('file-1')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ fileName: 'IMG.HEIC', contentType: 'image/heic', sizeBytes: 3, visibility: 'PRIVATE' })
    expect(calls[1]).toMatchObject({ url: 'https://storage.test/put', init: { method: 'PUT', headers: { 'content-type': 'image/heic' } } })
    expect(calls).toHaveLength(2)
  })

  it('não contacta a API quando o ficheiro não é aceite', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(uploadFile(new File(['x'], 'virus.exe'))).rejects.toThrow(/Formato não aceite/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('fileNameOf', () => {
  it('prefere o nome em UTF-8 (com acentos) ao nome simples', () => {
    expect(fileNameOf(`attachment; filename="=?UTF-8?Q?Recibos_mar=C3=A7o.zip?="; filename*=UTF-8''Recibos%20mar%C3%A7o.zip`)).toBe('Recibos março.zip')
    expect(fileNameOf('attachment; filename="lote.xml"')).toBe('lote.xml')
    expect(fileNameOf('')).toBe('ficheiro')
  })
})
