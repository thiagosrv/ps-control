import { useState, useEffect, useRef } from 'react'
import { saveDraft, clearDraft, recoverDraft, type EntryDraft, type DraftRecovery } from '@/lib/entryDraft'

// Mantém o rascunho igual ao que está na tela e o devolve quando a tela reabre.
// `onRecover` só pode usar funções estáveis (setState, form): vale a da 1ª renderização.
export function useEntryDraft(atual: EntryDraft | null, onRecover: (r: DraftRecovery) => void) {
  const texto = atual ? JSON.stringify(atual) : ''
  const haRascunho = useRef(false)
  const jaRecuperou = useRef(false)
  const [aoRecuperar] = useState(() => onRecover)

  // Só apaga depois que algo foi preenchido nesta tela: ao abrir, ela está vazia
  // e o rascunho salvo ainda precisa ser lido.
  useEffect(() => {
    if (texto) {
      saveDraft(JSON.parse(texto) as EntryDraft)
      haRascunho.current = true
    } else if (haRascunho.current) {
      clearDraft()
      haRascunho.current = false
    }
  }, [texto])

  useEffect(() => {
    if (jaRecuperou.current) return
    jaRecuperou.current = true
    recoverDraft().then((resultado) => {
      // Se o porteiro já começou outra entrada, não sobrescreve. O aviso de
      // "já consta no local" é só informativo e aparece de qualquer forma.
      if (resultado.estado === 'ja_dentro' || !haRascunho.current) aoRecuperar(resultado)
    })
  }, [aoRecuperar])
}
