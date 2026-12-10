import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import type { Visit, Visitor } from '@/types/app.types'
import type { VisitFormValues } from '@/lib/validators'
import { unformatCPF, normalizeText } from '@/lib/utils'

const VISIT_SELECT = `
  *,
  visitor:visitors(*, empreiteira:empreiteiras(*)),
  company_user:company_users(*, department:departments(id, name, description, created_at))
`

export function useVisits() {
  const [activeVisits, setActiveVisits] = useState<Visit[]>([])
  const [loading, setLoading] = useState(true)

  const fetchActive = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase
      .from('visits')
      .select(VISIT_SELECT)
      .eq('status', 'active')
      .order('checked_in_at', { ascending: false })
    setActiveVisits((data as unknown as Visit[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchActive()

    const channel = supabase
      .channel('active-visits')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visits' }, () => {
        fetchActive()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [fetchActive])

  async function createVisit(values: Omit<VisitFormValues, 'first_name' | 'last_name'> & { visitor_name: string },existingVisitorId?: string, visitorType: import('@/types/database.types').VisitorType = 'other', authorizedBy?: string): Promise<{ error: Error | null; visitId?: string }> {
    let visitorId = existingVisitorId

    if (!visitorId) {
      const { data: visitor, error: visitorError } = await supabase
        .from('visitors')
        .insert({
          full_name: values.visitor_name,
          company: values.visitor_company || null,
        })
        .select()
        .single()

      if (visitorError) {
        return { error: visitorError as Error }
      } else {
        visitorId = (visitor as Visitor).id
      }
    } else {
      await supabase
        .from('visitors')
        .update({
          company: values.visitor_company || null,
        })
        .eq('id', visitorId)
    }

    const { error, data: visitData } = await supabase.from('visits').insert({
      visitor_id: visitorId,
      visitor_type: visitorType,
      atividade: values.atividade || null,
      vehicle_plate: values.vehicle_plate ? values.vehicle_plate.toUpperCase() : null,
      status: 'active',
      authorized_by: authorizedBy || null,
    }).select('id').single()

    if (!error) await fetchActive()
    return { error: error as Error | null, visitId: (visitData as { id: string } | null)?.id }
  }

  // Devolve o visitId para a foto de entrada poder ser anexada ao registro.
  async function checkIn(visitorId: string, visitorType: import('@/types/database.types').VisitorType, authorizedBy?: string): Promise<{ error: Error | null; visitId?: string }> {
    const { error, data } = await supabase.from('visits').insert({
      visitor_id: visitorId,
      visitor_type: visitorType,
      status: 'active',
      authorized_by: authorizedBy || null,
    }).select('id').single()
    if (!error) await fetchActive()
    return { error: error as Error | null, visitId: (data as { id: string } | null)?.id }
  }

  async function endVisit(id: string) {
    const { error } = await supabase
      .from('visits')
      .update({ status: 'completed', checked_out_at: new Date().toISOString() })
      .eq('id', id)
    if (!error) await fetchActive()
    return error
  }

  // Baixa em lote: um único UPDATE (grava todos ou nenhum). O filtro por
  // status impede sobrescrever o horário de quem já saiu por outro aparelho.
  async function endVisits(ids: string[]) {
    const { data, error } = await supabase
      .from('visits')
      .update({ status: 'completed', checked_out_at: new Date().toISOString() })
      .in('id', ids)
      .eq('status', 'active')
      .select('id')
    if (!error) await fetchActive()
    return { error, total: data?.length ?? 0 }
  }

  async function fetchForReport(filters: {
    name?: string
    cpf?: string
    rg?: string
    plate?: string
    visitor_type?: string
    funcao?: string
    company?: string
    date_from?: string
    date_to?: string
  }) {
    function buildQuery() {
      let q = supabase
        .from('visits')
        .select(VISIT_SELECT)
        .order('checked_in_at', { ascending: false })

      if (filters.plate) q = q.ilike('vehicle_plate', `%${filters.plate}%`)
      if (filters.visitor_type === 'credenciado') q = q.in('visitor_type', ['employee', 'unregistered'])
      else if (filters.visitor_type === 'visitante') q = q.in('visitor_type', ['other', 'supplier', 'contractor'])
      if (filters.date_from) q = q.gte('checked_in_at', filters.date_from)
      if (filters.date_to) q = q.lte('checked_in_at', filters.date_to + 'T23:59:59')
      return q
    }

    // Busca em páginas de 1000 (limite do Supabase por requisição) até trazer
    // tudo que bate com os filtros de data/tipo/placa — antes cortava em 500
    // registros e os filtros de nome/CPF/RG/função/empresa abaixo (que são
    // aplicados no cliente) podiam nunca ver resultados que ficaram de fora do corte.
    const PAGE_SIZE = 1000
    let allData: Visit[] = []
    let offset = 0
    while (true) {
      const { data, error } = await buildQuery().range(offset, offset + PAGE_SIZE - 1)
      if (error) return { data: [], error }
      const page = (data as unknown as Visit[]) ?? []
      allData = allData.concat(page)
      if (page.length < PAGE_SIZE) break
      offset += PAGE_SIZE
    }

    let results = allData

    if (filters.name) {
      const q = filters.name.toLowerCase()
      results = results.filter((v) => v.visitor?.full_name.toLowerCase().includes(q))
    }
    if (filters.cpf) {
      const q = unformatCPF(filters.cpf)
      results = results.filter((v) => v.visitor?.cpf?.includes(q))
    }
    if (filters.rg) {
      const q = filters.rg.toLowerCase()
      results = results.filter((v) => v.visitor?.rg?.toLowerCase().includes(q))
    }
    if (filters.funcao) {
      const q = filters.funcao.toLowerCase()
      results = results.filter((v) => v.visitor?.funcao?.toLowerCase().includes(q))
    }
    if (filters.company) {
      const q = normalizeText(filters.company)
      results = results.filter((v) => {
        type VisitorWithEmp = Visitor & { empreiteira?: { razao_social: string } }
        const emp = (v.visitor as VisitorWithEmp)?.empreiteira?.razao_social
        const company = v.visitor?.company ?? emp ?? ''
        return normalizeText(company).includes(q)
      })
    }

    return { data: results, error: null }
  }

  return { activeVisits, loading, createVisit, checkIn, endVisit, endVisits, fetchForReport, refetch: fetchActive }
}

export function useVisitorSearch() {
  const searchByPrefix = useCallback(async (prefix: string): Promise<Visitor[]> => {
    if (prefix.replace(/\D/g, '').length < 5) return []
    const clean = prefix.replace(/\D/g, '')

    const { data } = await supabase
      .from('visitors')
      .select('*')
      .or(`cpf.ilike.${clean}%,rg.ilike.${clean}%`)
      .limit(10)

    return (data as Visitor[]) ?? []
  }, [])

  const searchVisitors = useCallback(async (query: string): Promise<Visitor[]> => {
    if (query.trim().length < 2) return []
    const clean = query.replace(/\D/g, '')
    const filter = clean.length >= 3
      ? `cpf.ilike.${clean}%,rg.ilike.${clean}%,full_name.ilike.%${query}%`
      : `full_name.ilike.%${query}%`
    const { data } = await supabase
      .from('visitors')
      .select('*, empreiteira:empreiteiras(*)')
      .or(filter)
      .limit(8)
    return (data as Visitor[]) ?? []
  }, [])

  const findByCPF = useCallback(async (cpf: string): Promise<Visitor | null> => {
    const clean = unformatCPF(cpf)
    if (clean.length < 11) return null
    const { data } = await supabase
      .from('visitors')
      .select('*')
      .eq('cpf', clean)
      .single()
    return (data as unknown as Visitor) ?? null
  }, [])

  const searchCompanies = useCallback(async (query: string): Promise<string[]> => {
    if (query.length < 5) return []
    const { data } = await supabase
      .from('visitors')
      .select('company')
      .ilike('company', `%${query}%`)
      .not('company', 'is', null)
      .limit(10)
    const unique = [...new Set((data ?? []).map((r) => r.company as string).filter(Boolean))]
    return unique
  }, [])

  return { searchByPrefix, searchVisitors, findByCPF, searchCompanies }
}
