// Combinazioni struttura + profili dei rilievi mai calcolate in FP PRO: le voci con ante che la
// trasmittanza blocca ("combinazione di profili mai calcolata"). Sola lettura.
// Uso: npx vite-node ponte/strumenti/combinazioni-mancanti.ts — report fuori dal repo (nomi dei clienti).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { alberoDellaVoce, codiceDaDxf } from '../../lib/fppro/calcolo/voce'
import { firmaProfili, sceltaAccostamenti, type VarianteAccostamenti } from '../../lib/fppro/calcolo/accostamenti'
import { eOscurante } from '../../lib/fppro/trasmittanza/oscuranti'
import type { NodoStruttura } from '../../lib/fppro/strutture-xml'
import type { VoceFpDati } from '../../types/rilievo-fp'

process.loadEnvFile('C:\\WinStudioPonte\\.env')
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const org = process.env.ORGANIZATION_ID!

async function tutte<T>(tabella: string, colonne: string, filtro?: (q: ReturnType<ReturnType<typeof sb.from>['select']>) => ReturnType<ReturnType<typeof sb.from>['select']>): Promise<T[]> {
  const out: T[] = []
  for (let da = 0; ; da += 1000) {
    let q = sb.from(tabella).select(colonne).eq('organization_id', org).range(da, da + 999)
    if (filtro) q = filtro(q)
    const { data, error } = await q
    if (error) throw new Error(`${tabella}: ${error.message}`)
    out.push(...(data as T[]))
    if (data.length < 1000) break
  }
  return out
}

const rilievi = await tutte<{ id: string; cliente_snapshot: Record<string, string | null> | null; created_at: string }>('rilievi_veloci', 'id, cliente_snapshot, created_at')
const perRilievo = new Map(rilievi.map(r => [r.id, r]))
const voci = (await tutte<{ rilievo_id: string; ordine: number; fp: VoceFpDati | null }>('rilievo_veloce_voci', 'rilievo_id, ordine, fp', q => q.not('fp', 'is', null)))
const idStrutture = [...new Set(voci.map(v => v.fp!.strutturaId))]
const strutture = new Map<string, { nome: string; albero: NodoStruttura[]; errore: string | null; serie: string[] }>()
for (let i = 0; i < idStrutture.length; i += 100) {
  const { data, error } = await sb.from('fp_strutture').select('id, nome, albero, errore, serie').in('id', idStrutture.slice(i, i + 100))
  if (error) throw new Error(error.message)
  for (const s of data) strutture.set(s.id, s)
}
const varianti = new Map<string, VarianteAccostamenti[]>()
for (const r of await tutte<{ nome: string; profili: string; nodi: VarianteAccostamenti['nodi'] }>('fp_accostamenti', 'nome, profili, nodi', q => q.eq('presente', true))) {
  varianti.set(r.nome, [...(varianti.get(r.nome) ?? []), { profili: r.profili, nodi: r.nodi }])
}

const cliente = (c: Record<string, string | null> | null | undefined) => !c ? '?' : c.tipo === 'azienda' && c.ragione_sociale ? c.ragione_sociale : [c.nome, c.cognome].filter(Boolean).join(' ') || c.ragione_sociale || '?'
const tutti = (n: NodoStruttura[]): NodoStruttura[] => n.flatMap(x => [x, ...tutti(x.figli)])
const cod = (f: string) => f.split(',').filter(Boolean).map(d => codiceDaDxf(d)).sort()

interface Mancante { nome: string; percorso: string; serie: string; firma: string; tipo: 'mai' | 'combinazione'; diverse: string; voci: string[] }
const mancanti = new Map<string, Mancante>()
let conAnte = 0, ok = 0
for (const v of voci) {
  const fp = v.fp!
  const s = strutture.get(fp.strutturaId)
  if (!s || s.errore || eOscurante(s.albero)) continue
  const albero = alberoDellaVoce({ albero: s.albero, telai: fp.telai, anta: fp.anta ?? undefined })
  if (!tutti(albero).some(n => n.tipo === 8610 || n.tipo === 8620)) continue
  conAnte++
  const scelta = sceltaAccostamenti(albero, varianti.get(s.nome))
  if (scelta?.esatta) { ok++; continue }
  const firma = firmaProfili(albero)
  let diverse = ''
  if (scelta) {
    const miei = cod(firma), suoi = cod(scelta.profili)
    const piu = miei.filter(c => !suoi.includes(c)), meno = suoi.filter(c => !miei.includes(c))
    diverse = `rilievo usa ${piu.join(', ') || '—'} al posto di ${meno.join(', ') || '—'}`
  }
  const k = `${s.nome}|${firma}`
  const r = perRilievo.get(v.rilievo_id)
  const etichetta = `${cliente(r?.cliente_snapshot)} (${r?.created_at.slice(0, 10)}) voce ${v.ordine + 1}`
  const m = mancanti.get(k) ?? { nome: s.nome, percorso: fp.percorso, serie: s.serie.join(', '), firma, tipo: scelta ? 'combinazione' : 'mai', diverse, voci: [] }
  m.voci.push(etichetta)
  mancanti.set(k, m)
}
const elenco = [...mancanti.values()].sort((a, b) => b.voci.length - a.voci.length || a.nome.localeCompare(b.nome))
const righe = [`Voci FP con ante: ${conAnte} — gia' calcolabili: ${ok} — bloccate: ${conAnte - ok} in ${elenco.length} combinazioni`, '']
for (const m of elenco) {
  righe.push(`${m.voci.length} voci · ${m.serie} · ${m.percorso || m.nome}`)
  righe.push(`  ${m.tipo === 'mai' ? 'STRUTTURA MAI CALCOLATA IN FP' : m.diverse}`)
  righe.push(`  profili: ${cod(m.firma).join(', ')}`)
  for (const x of m.voci) righe.push(`    - ${x}`)
}
mkdirSync('C:\\WinStudioPonte\\banco', { recursive: true })
writeFileSync('C:\\WinStudioPonte\\banco\\combinazioni-mancanti.txt', righe.join('\n'))
console.log(righe.slice(0, 1).join('\n'))
