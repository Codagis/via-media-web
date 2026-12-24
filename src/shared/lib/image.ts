/** Reduz o logo antes de o guardar. Na API real, a imagem vai diretamente para o storage por URL pré-assinada. */
export async function logoFromFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Escolha uma imagem (PNG, JPG ou SVG).')
  if (file.size > 5 * 1024 * 1024) throw new Error('A imagem tem de ter até 5 MB.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('Não foi possível ler a imagem.'))
      i.src = url
    })
    const scale = Math.min(1, 256 / Math.max(img.width || 256, img.height || 256))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round((img.width || 256) * scale)
    canvas.height = Math.round((img.height || 256) * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** O logo reduzido, para mostrar já e para enviar como ficheiro (a API só aceita JPG, PNG e HEIC; aqui sai sempre PNG). */
export async function logoImage(file: File): Promise<{ preview: string; image: File }> {
  const preview = await logoFromFile(file)
  const bytes = Uint8Array.from(atob(preview.split(',')[1]), (c) => c.charCodeAt(0))
  return { preview, image: new File([bytes], `${file.name.replace(/\.[^.]*$/, '') || 'logo'}.png`, { type: 'image/png' }) }
}
