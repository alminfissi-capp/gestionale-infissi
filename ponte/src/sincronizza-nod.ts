// Coppie dei NOD di FP PRO -> fp_nod_riempimenti (lib/fppro/nod.ts), cartella NOD accanto a STR.
// Da GLASSES.NOD e PANELS.NOD le coppie profilo + vetro/pannello; dagli altri NOD (uno per serie) le
// coppie profilo + profilo, col secondo profilo nella colonna riempimento: gli accostamenti delle ante
// per le combinazioni mai calcolate (calcolo/coppie.ts). Sola lettura dei file di FP PRO; si scrivono
// solo le righe nuove o cambiate.
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { coppieNod, coppieProfiliNod } from '../../lib/fppro/nod.ts'
import { aBlocchi } from '../../lib/fppro/sync-tabelle.ts'
import { log } from './log.ts'

const FILE_NOD = new Set(['GLASSES.NOD', 'PANELS.NOD'])
const PAGINA = 1000

/** Valori per coppia "profilo|riempimento", con il file da cui vengono. */
export function raggruppaCoppie(file: { nome: string; coppie: { profilo: string; riempimento: string; valore: number }[] }[]) {
  const out = new Map<string, { profilo: string; riempimento: string; valori: number[]; origine: string }>()
  for (const f of file) {
    for (const c of f.coppie) {
      const k = `${c.profilo}|${c.riempimento}`
      const r = out.get(k)
      if (r) {
        r.valori.push(c.valore)
        if (!r.origine.split(',').includes(f.nome)) r.origine += `,${f.nome}`
      } else out.set(k, { profilo: c.profilo, riempimento: c.riempimento, valori: [c.valore], origine: f.nome })
    }
  }
  for (const r of out.values()) r.valori.sort((a, b) => a - b)
  return out
}

export async function sincronizzaNod(supabase: SupabaseClient, orgId: string, cartellaStrutture: string): Promise<{ coppie: number; scritte: number }> {
  const cartella = join(dirname(cartellaStrutture.replace(/[\\/]+$/, '')), 'NOD')
  const tutti = (await readdir(cartella)).filter(f => /\.NOD$/i.test(f))
  if (!tutti.some(f => FILE_NOD.has(f.toUpperCase()))) throw new Error(`Nessun GLASSES.NOD / PANELS.NOD in ${cartella}`)
  const letti = []
  for (const nome of tutti) {
    const b = new Uint8Array(await readFile(join(cartella, nome)))
    letti.push({ nome: nome.toUpperCase(), coppie: FILE_NOD.has(nome.toUpperCase()) ? coppieNod(b) : coppieProfiliNod(b) })
  }
  const coppie = raggruppaCoppie(letti)

  const esistenti = new Map<string, { id: string; valori: number[]; origine: string | null; presente: boolean }>()
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await supabase.from('fp_nod_riempimenti').select('id, profilo, riempimento, valori, origine, presente')
      .eq('organization_id', orgId).order('id').range(da, da + PAGINA - 1)
    if (error) throw new Error(`fp_nod_riempimenti: ${error.message}`)
    for (const r of data as { id: string; profilo: string; riempimento: string; valori: (number | string)[]; origine: string | null; presente: boolean }[]) {
      esistenti.set(`${r.profilo}|${r.riempimento}`, { ...r, valori: r.valori.map(Number) })
    }
    if (data.length < PAGINA) break
  }
  const ora = new Date().toISOString()
  const daScrivere = [...coppie.entries()]
    .filter(([k, c]) => {
      const e = esistenti.get(k)
      return !e || !e.presente || e.origine !== c.origine || JSON.stringify(e.valori) !== JSON.stringify(c.valori)
    })
    .map(([, c]) => ({ organization_id: orgId, ...c, presente: true, sincronizzato_at: ora }))
  for (const blocco of aBlocchi(daScrivere, 500)) {
    const { error } = await supabase.from('fp_nod_riempimenti').upsert(blocco, { onConflict: 'organization_id,profilo,riempimento' })
    if (error) throw new Error(`fp_nod_riempimenti: ${error.message}`)
  }
  const assenti = [...esistenti.entries()].filter(([k, e]) => e.presente && !coppie.has(k)).map(([, e]) => e.id)
  for (const blocco of aBlocchi(assenti, 200)) {
    const { error } = await supabase.from('fp_nod_riempimenti').update({ presente: false, sincronizzato_at: ora })
      .eq('organization_id', orgId).in('id', blocco)
    if (error) throw new Error(`fp_nod_riempimenti: ${error.message}`)
  }
  log(`NOD: ${coppie.size} coppie (profilo + riempimento e profilo + profilo), ${daScrivere.length} scritte, ${assenti.length} non piu' presenti`)
  return { coppie: coppie.size, scritte: daScrivere.length }
}
