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

const MINIMO_BUSCA = 3

// Cada palavra digitada precisa ser o começo de alguma palavra do nome.
// Se tiver número, vale também o começo do CPF ou RG.
function combinaComBusca(visit: Visit, busca: string): boolean {
  const palavras = normalizeText(visit.visitor?.full_name ?? '').split(/\s+/)
  const termos = normalizeText(busca).split(/\s+/)
  if (termos.every((t) => palavras.some((p) => p.startsWith(t)))) return true
  if (!/\d/.test(busca)) return false
  const soDocumento = (s: string) => s.replace(/[^0-9a-z]/gi, '').toLowerCase()
  return [visit.visitor?.cpf, visit.visitor?.rg].some(
    (doc) => !!doc && soDocumento(doc).startsWith(soDocumento(busca)),
  )
}

// Filtro por empresa, busca por nome e seleção de várias pessoas para a baixa em lote.
export function useBatchSelection(activeVisits: Visit[]) {
  const [filtroEscolhido, setFiltroEscolhido] = useState('') // '' = todas
  const [busca, setBusca] = useState('')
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
  const daEmpresa = filtro ? activeVisits.filter((v) => chaveEmpresa(v) === filtro) : activeVisits
  const buscando = busca.trim().length >= MINIMO_BUSCA
  const visiveis = buscando ? daEmpresa.filter((v) => combinaComBusca(v, busca.trim())) : daEmpresa
  // A busca não desmarca ninguém: dá para procurar um nome, marcar e procurar o
  // próximo. A confirmação lista todos antes de gravar.
  const selecionados = daEmpresa.filter((v) => marcados.has(v.id))
  const todosMarcados = visiveis.length > 0 && visiveis.every((v) => marcados.has(v.id))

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

  // Marca ou desmarca só quem está na tela, sem mexer nos outros já marcados.
  function alternarTodos() {
    setMarcados((atual) => {
      const novo = new Set(atual)
      for (const v of visiveis) {
        if (todosMarcados) novo.delete(v.id)
        else novo.add(v.id)
      }
      return novo
    })
  }

  return {
    empresas, filtro, mudarFiltro, busca, setBusca, buscando, visiveis,
    selecionados, marcados, todosMarcados, alternar, alternarTodos, limpar,
  }
}
