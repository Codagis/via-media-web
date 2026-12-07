import { getStoredFile, type StoredFile } from '@/shared/lib/fileStore'
import { downloadBlob, placeholderPdf } from '@/shared/lib/zip'
import { Button, cn } from '@/shared/ui/kit'
import { Download, FileText } from 'lucide-react'
import { useEffect, useState } from 'react'

export async function loadFile(fileId: string | null | undefined, fallback: string[]): Promise<{ blob: Blob; real: StoredFile | null }> {
  const real = fileId ? await getStoredFile(fileId) : null
  return { blob: real?.blob ?? new Blob([placeholderPdf(fallback) as BlobPart], { type: 'application/pdf' }), real }
}

export function FilePreview({
  fileId,
  fileName,
  caption,
  fallback,
  title,
  className,
}: {
  fileId?: string | null
  fileName: string
  caption?: string
  fallback: string[]
  title: string
  className?: string
}) {
  const [shown, setShown] = useState<{ url: string; blob: Blob; kind: 'pdf' | 'image' | 'other'; real: StoredFile | null }>()
  const key = `${fileId ?? ''}|${fileName}|${fallback.join('|')}`
  useEffect(() => {
    let url: string | null = null
    let gone = false
    setShown(undefined)
    void loadFile(fileId, fallback).then(({ blob, real }) => {
      if (gone) return
      url = URL.createObjectURL(blob)
      const type = real?.type || 'application/pdf'
      setShown({ url, blob, real, kind: type === 'application/pdf' ? 'pdf' : type.startsWith('image/') && !/hei[cf]/.test(type) ? 'image' : 'other' })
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
        <iframe title={title} src={shown.url} className="h-[52vh] w-full" />
      ) : shown.kind === 'image' ? (
        <div className="grid h-[52vh] place-items-center overflow-auto bg-white p-2">
          <img src={shown.url} alt={title} className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <div className="grid h-[30vh] place-items-center p-6 text-center text-[13px] text-graphite">
          Este formato não se abre no navegador. Descarregue o ficheiro para o ver.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2 text-[12px] text-muted">
        <FileText className="size-3.5" />
        <span className="min-w-0 flex-1 truncate">
          {fileName}
          {caption ? ` · ${caption}` : ''}
          {shown && !shown.real && ' · exemplo da demonstração (ficheiro não guardado neste navegador)'}
        </span>
        {shown && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Download className="size-3.5" />}
            onClick={() => downloadBlob(shown.blob, shown.real?.name ?? fileName.replace(/\.\w+$/, '') + '.pdf')}
          >
            Descarregar
          </Button>
        )}
      </div>
    </div>
  )
}
