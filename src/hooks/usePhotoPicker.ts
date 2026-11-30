import { useState, useEffect, useCallback, useRef } from 'react'
import { compressImage } from '@/lib/image'

// Foto escolhida na câmera ou galeria. Já sai reduzida: a foto em tamanho cheio
// nunca fica guardada nem é desenhada na tela.
export function usePhotoPicker() {
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  // Descarta o resultado de uma foto que foi cancelada enquanto era preparada.
  const pedido = useRef(0)

  // Solta a memória da miniatura anterior.
  useEffect(() => {
    if (!preview) return
    return () => URL.revokeObjectURL(preview)
  }, [preview])

  const clear = useCallback(() => {
    pedido.current++
    setPhoto(null)
    setPreview(null)
    setPreparing(false)
  }, [])

  const onChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    input.value = '' // permite escolher o mesmo arquivo de novo
    if (!file) return

    const atual = ++pedido.current
    setPreparing(true)
    const reduzida = await compressImage(file)
    if (atual !== pedido.current) return

    setPhoto(reduzida)
    setPreview(URL.createObjectURL(reduzida))
    setPreparing(false)
  }, [])

  return { photo, preview, preparing, onChange, clear }
}
