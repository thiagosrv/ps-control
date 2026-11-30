// Reduz a foto da câmera assim que é escolhida: ~3,4 MB viram algumas centenas de
// KB. Alivia a memória do celular, continua legível para evidência e não enche o
// Storage do Supabase.
const LADO_MAXIMO = 1280
const QUALIDADE = 0.75

// Se algo falhar (formato não suportado, navegador antigo), devolve o arquivo
// original: é melhor enviar uma foto pesada do que perder a evidência.
export async function compressImage(file: File): Promise<File> {
  let bitmap: ImageBitmap | undefined
  const canvas = document.createElement('canvas')
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.round(bitmap.width * escala)
    canvas.height = Math.round(bitmap.height * escala)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALIDADE))
    if (!blob || blob.size >= file.size) return file

    const nome = file.name.replace(/\.[^.]+$/, '') || 'foto'
    return new File([blob], `${nome}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    // Libera a memória na hora, sem esperar o coletor do navegador.
    bitmap?.close()
    canvas.width = 0
    canvas.height = 0
  }
}
