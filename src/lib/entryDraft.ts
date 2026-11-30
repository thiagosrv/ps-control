// Entrada em andamento: se o celular encerrar o app (pouca memória ao abrir a
// câmera) ou ele recarregar, o porteiro não precisa preencher tudo de novo.
// A foto não é guardada.
import { supabase } from '@/lib/supabase'
import { toTitleCase } from '@/lib/utils'
import type { VisitFormValues } from '@/lib/validators'
import type { Visitor } from '@/types/app.types'

const CHAVE = 'ps-entrada-em-andamento'
const VALIDADE_MS = 15 * 60 * 1000

export type EntryDraft =
  | { tipo: 'credenciado'; visitorId: string }
  | { tipo: 'visitor'; visitorId?: string; values: VisitFormValues }

export function saveDraft(draft: EntryDraft) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ ...draft, salvoEm: Date.now() }))
  } catch { /* celular sem espaço: segue sem rascunho */ }
}

export function clearDraft() {
  try {
    localStorage.removeItem(CHAVE)
  } catch { /* sem localStorage */ }
}

export function loadDraft(): EntryDraft | null {
  try {
    const texto = localStorage.getItem(CHAVE)
    if (!texto) return null
    const draft = JSON.parse(texto) as EntryDraft & { salvoEm: number }
    if (Date.now() - draft.salvoEm > VALIDADE_MS) {
      clearDraft()
      return null
    }
    return draft
  } catch {
    return null
  }
}

export type DraftRecovery =
  | { estado: 'recuperar'; draft: EntryDraft; visitor: Visitor | null }
  | { estado: 'ja_dentro'; nome: string }
  | { estado: 'nada' }

// Consulta o banco antes de devolver o rascunho: o app pode ter fechado depois de
// gravar a entrada, e recuperar o formulário levaria a registrar em duplicidade.
export async function recoverDraft(): Promise<DraftRecovery> {
  const draft = loadDraft()
  if (!draft) return { estado: 'nada' }

  let visitor: Visitor | null = null
  if (draft.visitorId) {
    const { data, error } = await supabase
      .from('visitors')
      .select('*, empreiteira:empreiteiras(*)')
      .eq('id', draft.visitorId)
      .maybeSingle()
    if (error) return { estado: 'nada' } // sem internet: tenta na próxima vez
    if (!data) {
      clearDraft()
      return { estado: 'nada' }
    }
    visitor = data as unknown as Visitor
  }

  let nome = visitor?.full_name ?? ''
  if (!nome && draft.tipo === 'visitor' && draft.values.first_name && draft.values.last_name) {
    nome = `${toTitleCase(draft.values.first_name)} ${toTitleCase(draft.values.last_name, true)}`
  }

  if (nome) {
    const ativas = supabase
      .from('visits')
      .select('id, visitor:visitors!inner(full_name)')
      .eq('status', 'active')
    const { data, error } = await (draft.visitorId
      ? ativas.eq('visitor_id', draft.visitorId)
      : ativas.eq('visitor.full_name', nome)
    ).limit(1)
    if (error) return { estado: 'nada' }
    if (data.length > 0) {
      clearDraft()
      return { estado: 'ja_dentro', nome }
    }
  }

  return { estado: 'recuperar', draft, visitor }
}
