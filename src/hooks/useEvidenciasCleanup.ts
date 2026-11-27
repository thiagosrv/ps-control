import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'

export const DIAS_RETENCAO = 30
const BUCKET = 'visit-photos'
const LOTE = 100
const CHAVE_ULTIMA_LIMPEZA = 'ps-limpeza-evidencias'
// O tablet da portaria pode ficar dias sem recarregar o app.
const INTERVALO_VERIFICACAO = 6 * 60 * 60 * 1000

// ".../object/public/visit-photos/<visita>/<arquivo>" → "<visita>/<arquivo>"
function caminhoNoStorage(url: string): string {
  const caminho = url.split(`/${BUCKET}/`)[1] ?? ''
  return decodeURIComponent(caminho.split('?')[0])
}

// Apaga as fotos com mais de 30 dias (arquivo + linha em visit_photos).
// O registro da visita continua no histórico.
// Quem garante o prazo é o banco: a policy de limpeza_evidencias_30dias.sql só
// deixa apagar arquivos com mais de 30 dias, mesmo que o relógio do aparelho
// esteja errado. Sem a policy instalada na obra, nada é apagado.
async function limparEvidenciasAntigas(): Promise<Error | null> {
  const limite = new Date(Date.now() - DIAS_RETENCAO * 24 * 60 * 60 * 1000).toISOString()

  while (true) {
    const { data, error } = await supabase
      .from('visit_photos')
      .select('id, photo_url')
      .lt('created_at', limite)
      .order('created_at', { ascending: false })
      .limit(LOTE)
    if (error) return error as Error

    const fotos = (data ?? []) as { id: string; photo_url: string }[]
    if (fotos.length === 0) return null

    const { data: removidos, error: erroStorage } = await supabase.storage
      .from(BUCKET)
      .remove(fotos.map((f) => caminhoNoStorage(f.photo_url)))
    if (erroStorage) return erroStorage as Error

    // O Storage devolve só o que apagou de fato. A linha só sai junto com o
    // arquivo, senão ele ficaria órfão ocupando espaço.
    const apagados = new Set((removidos ?? []).map((r) => r.name))
    const ids = fotos.filter((f) => apagados.has(caminhoNoStorage(f.photo_url))).map((f) => f.id)
    if (ids.length === 0) return null

    const { error: erroBanco } = await supabase.from('visit_photos').delete().in('id', ids)
    if (erroBanco) return erroBanco as Error

    if (fotos.length < LOTE) return null
  }
}

// Roda no máximo uma vez por dia em cada aparelho logado.
export function useEvidenciasCleanup(logado: boolean) {
  useEffect(() => {
    if (!logado) return

    async function verificar() {
      const hoje = new Date().toDateString()
      try {
        if (localStorage.getItem(CHAVE_ULTIMA_LIMPEZA) === hoje) return
      } catch { /* sem localStorage: roda mesmo assim */ }

      const error = await limparEvidenciasAntigas()
      if (error) {
        console.warn('[PS Control] Limpeza de evidências falhou:', error.message)
        return
      }
      try {
        localStorage.setItem(CHAVE_ULTIMA_LIMPEZA, hoje)
      } catch { /* idem */ }
    }

    verificar()
    const timer = setInterval(verificar, INTERVALO_VERIFICACAO)
    return () => clearInterval(timer)
  }, [logado])
}
