import { useState } from 'react'
import { normalizeText } from '@/lib/utils'
import type { Visit, Visitor } from '@/types/app.types'

type VisitorWithEmp = Visitor & { empreiteira?: { razao_social: string } }

const SEM_EMPRESA = '__sem_empresa__'

// Mesma regra exibida na lista "No local agora": empreiteira, senão empresa.
export function empresaDaVisita(visit: Visit): string {
  const emp = (visit.visitor as VisitorWithEmp)?.empreiteira?.razao_social
  return (emp ?? visit.visitor?.company ?? '').trim()
}

// Ignora acento e maiúsculas para não separar a mesma empresa em duas.
function chaveEmpresa(visit: Visit): string {
  return normalizeText(empresaDaVisita(visit)) || SEM_EMPRESA
}

// Filtro por empresa + seleção de várias pessoas para a baixa em lote.
export function useBatchSelection(activeVisits: Visit[]) {
  const [filtroEscolhido, setFiltroEscolhido] = useState('') // '' = todas
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(() => new Set())

  const grupos = new Map<string, { chave: string; nome: string; total: number }>()
  for (const visit of activeVisits) {
    const chave = chaveEmpresa(visit)
    const grupo = grupos.get(chave)
    if (grupo) grupo.total++
    else grupos.set(chave, { chave, nome: empresaDaVisita(visit) || 'Sem empresa', total: 1 })
  }
  const empresas = [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  // Se a última pessoa da empresa filtrada saiu, volta para "Todas".
  const filtro = grupos.has(filtroEscolhido) ? filtroEscolhido : ''
  const visiveis = filtro ? activeVisits.filter((v) => chaveEmpresa(v) === filtro) : activeVisits
  // Só conta quem está aparecendo na tela.
  const selecionados = visiveis.filter((v) => marcados.has(v.id))
  const todosMarcados = visiveis.length > 0 && selecionados.length === visiveis.length

  function limpar() {
    setMarcados(new Set())
  }

  function mudarFiltro(chave: string) {
    setFiltroEscolhido(chave)
    limpar()
  }

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual)
      if (!novo.delete(id)) novo.add(id)
      return novo
    })
  }

  function alternarTodos() {
    setMarcados(new Set(todosMarcados ? [] : visiveis.map((v) => v.id)))
  }

  return { empresas, filtro, mudarFiltro, visiveis, selecionados, marcados, todosMarcados, alternar, alternarTodos, limpar }
}
