import { useState } from 'react'
import { createPortal } from 'react-dom'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { empresaDaVisita } from '@/hooks/useBatchSelection'
import type { Visit } from '@/types/app.types'

const NAVY = 'oklch(0.188 0.075 262)'
const RED = 'oklch(0.5 0.18 25)'

interface BatchExitProps {
  selecionados: Visit[]
  onLimpar: () => void
  // Grava a saída dos selecionados; devolve true se deu certo.
  onConfirmar: () => Promise<boolean>
}

// Barra de rodapé da baixa em lote e a confirmação com a lista de nomes.
export function BatchExit({ selecionados, onLimpar, onConfirmar }: BatchExitProps) {
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const total = selecionados.length
  const pessoas = total === 1 ? '1 pessoa' : `${total} pessoas`

  function fechar() {
    if (!salvando) setConfirmando(false)
  }

  async function confirmar() {
    if (salvando) return
    setSalvando(true)
    const ok = await onConfirmar()
    setSalvando(false)
    if (ok) setConfirmando(false)
  }

  return (
    <>
      <div
        className="sticky bottom-0 z-20 mt-3 flex items-center gap-2 rounded-xl border-2 bg-white p-2 shadow-lg"
        style={{ borderColor: RED }}
      >
        <Button type="button" variant="outline" className="h-12" onClick={onLimpar}>
          Limpar
        </Button>
        <Button
          type="button"
          className="h-12 flex-1 gap-2 text-base font-bold text-white"
          style={{ backgroundColor: RED }}
          onClick={() => setConfirmando(true)}
        >
          <LogOut className="h-4 w-4" />
          Dar baixa em lote ({total})
        </Button>
      </div>

      {confirmando && createPortal(
        <>
          <div className="fixed inset-0 z-40 bg-black/50" onClick={fechar} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="baixa-lote-titulo"
            className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h3 id="baixa-lote-titulo" className="text-base font-bold mb-1" style={{ color: NAVY }}>
              Dar baixa em lote
            </h3>
            <p className="text-sm text-slate-500 mb-3">
              Registrar a saída de <strong>{pessoas}</strong>?
            </p>

            <ul className="mb-5 min-h-0 overflow-y-auto rounded-lg border divide-y">
              {selecionados.map((visit) => (
                <li key={visit.id} className="px-3 py-2">
                  <p className="text-sm font-semibold text-slate-800">{visit.visitor?.full_name}</p>
                  <p className="text-xs text-slate-500">{empresaDaVisita(visit) || 'Sem empresa'}</p>
                </li>
              ))}
            </ul>

            <div className="flex gap-3">
              <Button type="button" variant="outline" className="h-12 flex-1" disabled={salvando} onClick={fechar}>
                Cancelar
              </Button>
              <Button
                type="button"
                className="h-12 flex-1 font-bold text-white"
                style={{ backgroundColor: RED }}
                disabled={salvando}
                onClick={confirmar}
              >
                {salvando ? 'Salvando…' : 'Confirmar saída'}
              </Button>
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  )
}
