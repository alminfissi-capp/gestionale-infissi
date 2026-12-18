import type { createClient } from '@/lib/supabase/server'
import { selectAll } from '@/lib/supabase/paginate'

type Supabase = Awaited<ReturnType<typeof createClient>>
const BLOCCO = 150

/** Righe di una tabella fp_* con la colonna in una lista di valori, a blocchi e a pagine (solo righe presenti). */
export async function inLista<T>(
  supabase: Supabase, orgId: string, tabella: string, colonne: string, colonna: string, valori: (string | number)[], ordine = 'fp_id',
): Promise<T[]> {
  const unici = [...new Set(valori)]
  const out: T[] = []
  for (let i = 0; i < unici.length; i += BLOCCO) {
    const blocco = unici.slice(i, i + BLOCCO)
    out.push(...await selectAll<T>((a, b) =>
      supabase.from(tabella).select(colonne).eq('organization_id', orgId).eq('presente', true).in(colonna, blocco)
        .order(ordine).range(a, b) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>))
  }
  return out
}
