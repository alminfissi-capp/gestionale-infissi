// Stato della trasmittanza sulle voci con ante di tutti i rilievi (aree e Uf degli incroci): calcolabili dalla variante esatta,
// composte a coppie di profili (calcolo/coppie.ts) o bloccate, coi motivi raggruppati. Sola lettura.
// Uso: npx vite-node ponte/strumenti/combinazioni-mancanti.ts — report fuori dal repo (nomi dei clienti).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { alberoDellaVoce } from '../../lib/fppro/calcolo/voce'
import { RIGA_COPPIE, type DizionarioCoppie } from '../../lib/fppro/calcolo/coppie'
import { RIGA_FERMAVETRI, type RegoleFermavetri } from '../../lib/fppro/calcolo/fermavetri'
import type { VarianteAccostamenti } from '../../lib/fppro/calcolo/accostamenti'
import { eOscurante } from '../../lib/fppro/calcolo/oscuranti'
import { valoreNod, type CoppiaNod } from '../../lib/fppro/nod'
import { areeVoce, AVVISO_COMPOSTA } from '../../lib/fppro/trasmittanza/aree'
import { ufDaBordi } from '../../lib/fppro/trasmittanza/voce'
import type { RigaIncrocio } from '../../lib/fppro/trasmittanza/incroci'
import { applicaFermavetri } from '../../lib/fppro/calcolo/fermavetri'
import { codiceDaDxf } from '../../lib/fppro/calcolo/voce'
import type { NodoStruttura } from '../../lib/fppro/strutture-xml'
import type { VoceFpDati } from '../../types/rilievo-fp'

process.loadEnvFile('C:\\WinStudioPonte\\.env')
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const org = process.env.ORGANIZATION_ID!
type Query = ReturnType<ReturnType<typeof sb.from>['select']>

async function tutte<T>(tabella: string, colonne: string, filtro?: (q: Query) => Query): Promise<T[]> {
  const out: T[] = []
  for (let da = 0; ; da += 1000) {
    let q = sb.from(tabella).select(colonne).eq('organization_id', org).order('id').range(da, da + 999)
    if (filtro) q = filtro(q)
    const { data, error } = await q
    if (error) throw new Error(`${tabella}: ${error.message}`)
    out.push(...(data as T[]))
    if (data.length < 1000) break
  }
  return out
}

const rilievi = new Map((await tutte<{ id: string; cliente_snapshot: Record<string, string | null> | null; created_at: string }>('rilievi_veloci', 'id, cliente_snapshot, created_at')).map(r => [r.id, r]))
const voci = await tutte<{ rilievo_id: string; ordine: number; fp: VoceFpDati | null }>('rilievo_veloce_voci', 'rilievo_id, ordine, fp', q => q.not('fp', 'is', null))
const idStrutture = [...new Set(voci.map(v => v.fp!.strutturaId))]
const strutture = new Map<string, { nome: string; albero: NodoStruttura[]; errore: string | null; l_nominale: number | null; h_nominale: number | null }>()
for (let i = 0; i < idStrutture.length; i += 100) {
  const { data, error } = await sb.from('fp_strutture').select('id, nome, albero, errore, l_nominale, h_nominale').in('id', idStrutture.slice(i, i + 100))
  if (error) throw new Error(error.message)
  for (const s of data) strutture.set(s.id, s)
}
const varianti = new Map<string, VarianteAccostamenti[]>()
let dizionario: DizionarioCoppie | null = null
let regole: RegoleFermavetri | null = null
for (const r of await tutte<{ nome: string; profili: string; nodi: VarianteAccostamenti['nodi'] }>('fp_accostamenti', 'nome, profili, nodi', q => q.eq('presente', true))) {
  if (r.nome === RIGA_COPPIE) { dizionario = r.nodi as unknown as DizionarioCoppie; continue }
  if (r.nome === RIGA_FERMAVETRI) { regole = r.nodi as unknown as RegoleFermavetri; continue }
  varianti.set(r.nome, [...(varianti.get(r.nome) ?? []), { profili: r.profili, nodi: r.nodi }])
}
const righeNod = (await tutte<{ profilo: string; riempimento: string; valori: (number | string)[] }>('fp_nod_riempimenti', 'profilo, riempimento, valori', q => q.eq('presente', true)))
  .flatMap(r => r.valori.map((v): CoppiaNod => ({ profilo: r.profilo, riempimento: r.riempimento, valore: Number(v) })))
const indiceNod = new Map<string, CoppiaNod[]>()
for (const r of righeNod) { const k = `${r.profilo}|${r.riempimento}`.toUpperCase(); indiceNod.set(k, [...(indiceNod.get(k) ?? []), r]) }
const nod = (p: string, r: string) => valoreNod(indiceNod.get(`${p}|${r}`.toUpperCase()) ?? [], p, r)
const sezioni = new Map((await tutte<{ codice: string; vista: number | null; aletta: number | null }>('fp_profili_sezioni', 'codice, vista, aletta', q => q.eq('presente', true)))
  .map(s => [s.codice.trim().toUpperCase(), s]))
const sezione = (c: string) => { const s = sezioni.get(c.trim().toUpperCase()); return s && Number(s.vista) > 0 ? { vista: Number(s.vista), aletta: Number(s.aletta ?? 0) } : null }

const spessori: Record<string, number> = Object.fromEntries((await tutte<{ codice: string; spessore: number | null }>('fp_vetri', 'codice, spessore', q => q.eq('presente', true)))
  .filter(r => Number(r.spessore) > 0).map(r => [r.codice.toUpperCase(), Number(r.spessore)]))
const incroci = (await tutte<RigaIncrocio & { uf: number | null }>('fp_trasmittanze_incroci', 'uf, profili, binario', q => q.eq('presente', true)))
  .map(r => ({ ...r, uf: r.uf === null ? null : Number(r.uf) }))
const cliente = (c: Record<string, string | null> | null | undefined) => !c ? '?' : c.tipo === 'azienda' && c.ragione_sociale ? c.ragione_sociale : [c.nome, c.cognome].filter(Boolean).join(' ') || c.ragione_sociale || '?'
const tutti = (n: NodoStruttura[]): NodoStruttura[] => n.flatMap(x => [x, ...tutti(x.figli)])

let esatte = 0, composte = 0
const bloccate = new Map<string, string[]>()
const elencoComposte: string[] = []
const elencoScorrevoli: string[] = []
for (const v of voci) {
  const fp = v.fp!
  const s = strutture.get(fp.strutturaId)
  if (!s || s.errore || eOscurante(s.albero)) continue
  if (!tutti(alberoDellaVoce({ albero: s.albero, telai: fp.telai, anta: fp.anta ?? undefined })).some(n => n.tipo === 8610 || n.tipo === 8620)) continue
  const r = rilievi.get(v.rilievo_id)
  const etichetta = `${cliente(r?.cliente_snapshot)} (${r?.created_at.slice(0, 10)}) voce ${v.ordine + 1} · ${fp.percorso || s.nome}`
  const esito = areeVoce({
    albero: s.albero, telai: fp.telai, anta: fp.anta ?? undefined,
    L: fp.larghezza!, H: fp.altezza!, L0: s.l_nominale ?? fp.larghezza!, H0: s.h_nominale ?? fp.altezza!,
    quote: fp.quote ?? {}, accostamenti: varianti.get(s.nome) ?? [],
    pannelliScelti: Object.fromEntries(Object.entries(fp.pannelli ?? {}).map(([k, x]) => [k, x.codice])),
    vetriScelti: Object.fromEntries(Object.entries(fp.vetri ?? {}).map(([k, x]) => [k, x.codice])),
    ...(dizionario ? { coppie: { dizionario, nodProfili: nod } } : {}),
    ...(regole ? { fermavetri: { regole, spessori } } : {}),
  }, sezione, nod)
  const scorrevole = tutti(s.albero).some(n => n.tipo === 8620)
  if (scorrevole) elencoScorrevoli.push(`${etichetta}: ${'bloccato' in esito ? esito.bloccato.join(' | ') : 'aree ok'}`)
  if (!('bloccato' in esito)) {
    // Uf degli incroci (come la pagina): serie dei profili dall'albero della voce.
    const serieDi = new Map<string, string>()
    const albero = applicaFermavetri(alberoDellaVoce({ albero: s.albero, telai: fp.telai, anta: fp.anta ?? undefined }),
      Object.fromEntries(Object.entries(fp.vetri ?? {}).map(([k, x]) => [k, x.codice])), spessori, regole)
    for (const n of tutti(albero)) for (const p of n.pezzi) if (p.dxf && p.serie) serieDi.set(codiceDaDxf(p.dxf).toUpperCase(), p.serie)
    const uf = ufDaBordi(esito.bordi, c => serieDi.get(c.toUpperCase()) ?? null, incroci, esito.soloUfUniforme)
    if (uf.motivi.length > 0) {
      for (const m of uf.motivi) bloccate.set(`Uf: ${m}`, [...(bloccate.get(`Uf: ${m}`) ?? []), etichetta])
      if (scorrevole) elencoScorrevoli[elencoScorrevoli.length - 1] += ` → Uf: ${uf.motivi.join(' | ')} [${uf.incroci.map(i => i.codici.join('+') + '=' + i.uf).join(', ')}]`
      continue
    }
    if (scorrevole) elencoScorrevoli[elencoScorrevoli.length - 1] += ' → CALCOLABILE'
  }
  if ('bloccato' in esito) {
    for (const m of esito.bloccato) bloccate.set(m, [...(bloccate.get(m) ?? []), etichetta])
  } else if (esito.avvisi.includes(AVVISO_COMPOSTA)) { composte++; elencoComposte.push(etichetta) }
  else esatte++
}
const nBloccate = new Set([...bloccate.values()].flat()).size
const righe = [`Voci FP con ante (persiane escluse): ${esatte + composte + nBloccate} — dalla variante esatta: ${esatte} — composte a coppie: ${composte} — bloccate: ${nBloccate}`, '']
righe.push('SCORREVOLI', ...elencoScorrevoli.map(x => `  - ${x}`), '')
righe.push('COMPOSTE A COPPIE', ...elencoComposte.map(x => `  - ${x}`), '', 'BLOCCATE, PER MOTIVO')
for (const [m, vv] of [...bloccate].sort((a, b) => b[1].length - a[1].length)) {
  righe.push(`${vv.length} · ${m}`, ...vv.map(x => `    - ${x}`))
}
mkdirSync('C:\\WinStudioPonte\\banco', { recursive: true })
writeFileSync('C:\\WinStudioPonte\\banco\\combinazioni-mancanti.txt', righe.join('\n'))
console.log(righe[0])
