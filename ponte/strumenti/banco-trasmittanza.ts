// Banco di prova dei certificati di trasmittanza contro i calcoli salvati in FP PRO.
// npx vite-node ponte/strumenti/banco-trasmittanza.ts [filtro sul nome della commessa]
//
// Per ogni voce con un calcolo di trasmittanza in FP PRO (stato_commesse_termotrasmittanza, label = voce):
// ricostruisce la voce dal file JOB, calcola aree, sezioni e Uf come WinStudio, e usa Ug e Psi del calcolo
// FP (cosi' il confronto isola geometria e Uf). Sola lettura di MySQL e dell'archivio FP PRO.
// Report in C:\WinStudioPonte\banco (fuori dal repository: contiene i nomi dei clienti).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { apriDbSolaLettura } from '../src/mysql-sola-lettura'
import { strutturaDaXml, type NodoStruttura } from '../../lib/fppro/strutture-xml'
import { TABELLE_SYNC } from '../../lib/fppro/sync-tabelle'
import { LARGHEZZE_PREDEFINITE } from '../../lib/fppro/calcolo/geometria'
import { accostamentiDaCampione, firmaProfili } from '../../lib/fppro/calcolo/accostamenti'
import { codiceDaDxf } from '../../lib/fppro/calcolo/voce'
import { areeVoce } from '../../lib/fppro/trasmittanza/aree'
import { coppieNod, valoreNod } from '../../lib/fppro/nod'
import { calcolaUw, arrotonda } from '../../lib/fppro/trasmittanza/formula'
import type { RigaIncrocio } from '../../lib/fppro/trasmittanza/incroci'
import { ufDaBordi } from '../../lib/fppro/trasmittanza/voce'
import { USCITA, fileJobCommessa, fileJobVoce, leggiXml, sezioneArchivio } from './commesse-fp'

process.loadEnvFile(process.env.PONTE_ENV ?? 'C:\\WinStudioPonte\\.env')
const filtro = process.argv[2] ?? ''
const db = await apriDbSolaLettura({
  host: process.env.FP_MYSQL_HOST, port: Number(process.env.FP_MYSQL_PORT), user: process.env.FP_MYSQL_USER,
  password: process.env.FP_MYSQL_PASSWORD, database: process.env.FP_MYSQL_DATABASE,
})
type Riga = Record<string, unknown>
const q = async (sql: string, p: unknown[] = []) => (await db.leggi(sql, p)) as Riga[]
const n = (v: unknown) => Number(v ?? 0) || 0
const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const tuttiNodi = (nodi: NodoStruttura[]): NodoStruttura[] => nodi.flatMap(x => [x, ...tuttiNodi(x.figli)])
const scarto = (ws: number, fp: number) => (fp === 0 ? (ws === 0 ? 0 : Infinity) : (ws - fp) / fp * 100)
const pct = (v: number) => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : 'n/d')

// Incroci come li copia il ponte (stessa mappatura della sincronizzazione).
const tabIncroci = TABELLE_SYNC.find(t => t.supabase === 'fp_trasmittanze_incroci')!
const righeIncroci = (await q(tabIncroci.sql)).map(r => tabIncroci.mappa(r)) as unknown as RigaIncrocio[]

// Coppie profilo + riempimento dei NOD dell'archivio, come le sincronizza il ponte.
const righeNod = ['GLASSES.NOD', 'PANELS.NOD'].flatMap(f => coppieNod(new Uint8Array(readFileSync(`C:\\FP_PRO\\ARCHIVI_EDILSIDER_NEW\\NOD\\${f}`))))
const nod = (p: string, r: string) => valoreNod(righeNod, p, r)

const calcoli = await q(
  'select t.*, sc.nomecommessa from stato_commesse_termotrasmittanza t join statocommesse sc on sc.pkid = t.stato_commesse_id ' +
  'where sc.nomecommessa like ? order by sc.nomecommessa, t.label', [`%${filtro}%`])

const chiaveIncrocio = (codici: string[], binario: number) => {
  const a = codici.map(c => c.toUpperCase())
  const b = [...a].reverse()
  return `${(a.join('+') < b.join('+') ? a : b).join('+')}#${binario}`
}

const righe: string[] = []
let identiche = 0
let confrontate = 0
for (const c of calcoli) {
  const nome = s(c.nomecommessa)
  // La label del calcolo non e' sempre il numero della voce (105-2024: label 12, voce 1 con Label 000011):
  // si prende la voce col numero della label se le misure tornano col denominatore di FP, altrimenti
  // l'unica voce della commessa con L x H = denominatore. Come e' stata abbinata finisce nel report.
  const areaFp = n(c.denominatore)
  const misure = (f: string) => { const jr = leggiXml(f).FP_JOBRECORD; return { jr, L: n(jr.StyleL), H: n(jr.StyleH) } }
  const torna = (m: { L: number; H: number }) => Math.abs(m.L * m.H / 1e6 - areaFp) < 0.0005
  let scelta: { nv: number; file: string; come: string } | null = null
  const perLabel = fileJobVoce(nome, n(c.label))
  if (perLabel && torna(misure(perLabel))) scelta = { nv: n(c.label), file: perLabel, come: 'per numero di voce' }
  else {
    const candidate = fileJobCommessa(nome).filter(v => torna(misure(v.file)))
    if (candidate.length === 1) scelta = { ...candidate[0], come: `per misure (label ${s(c.label)})` }
    else { righe.push(`${nome} label ${s(c.label)}: voce non abbinata (${candidate.length} voci con area ${areaFp})`); continue }
  }
  const nv = scelta.nv
  const titolo = `${nome} voce ${nv} (abbinata ${scelta.come})`
  try {
    const { jr, L, H } = misure(scelta.file)
    const st = strutturaDaXml({ FP_TREE: jr.FP_TREE })
    // Codice -> percorso DXF e serie dai pezzi della voce.
    const dxfDi = new Map<string, string>()
    const serieDi = new Map<string, string>()
    for (const nd of tuttiNodi(st.albero)) for (const p of nd.pezzi) {
      if (!p.dxf) continue
      dxfDi.set(codiceDaDxf(p.dxf).toUpperCase(), p.dxf)
      if (p.serie) serieDi.set(codiceDaDxf(p.dxf).toUpperCase(), p.serie)
    }
    const sezione = (codice: string) => {
      const d = dxfDi.get(codice.toUpperCase())
      return d ? sezioneArchivio(d) : null
    }
    // Accostamenti della voce stessa (posizioni reali scritte da FP PRO nel JOB).
    const nodi = accostamentiDaCampione(st.albero, { L, H }, LARGHEZZE_PREDEFINITE, d => sezioneArchivio(d))
    const aree = areeVoce({ albero: st.albero, L, H, L0: L, H0: H, quote: {}, accostamenti: [{ profili: firmaProfili(st.albero), nodi }] }, sezione, nod)
    const fp = {
      ag: n(c.areavetri), ap: n(c.areapannelli), af: n(c.areaprofili), lg: n(c.perimetrovetri), uf: n(c.trasmtermicaprofilimedia),
      ug: n(c.trasmtermicavetricustom) || n(c.trasmtermicavetrimedia), psi: n(c.psivetricustom) || n(c.psivetrimedia), uw: n(c.trasmittanzatermica),
    }
    const incrociFp = await q('select * from stato_commesse_termtrasmprofcomb where stato_commesse_termtrasm_id = ?', [c.pkid])
    const setFp = new Set(incrociFp.map(r => {
      const codici: string[] = []
      for (let i = 1; i <= 10; i++) { const x = s(r[`codice${String(i).padStart(2, '0')}`]); if (x) codici.push(x) }
      return `${chiaveIncrocio(codici, n(r.binarioscorrevole))} (${n(r.trasmittanzatermica)})`
    }))
    righe.push(`\n${titolo} · ${s(jr.Str_Origine).split('\\').pop()} · ${L} x ${H}`)
    righe.push(`  FP: Ag ${fp.ag} Ap ${fp.ap} Af ${fp.af} Lg ${fp.lg} Uf ${fp.uf} Ug ${fp.ug} Psi ${fp.psi} → Uw ${fp.uw}`)
    righe.push(`  incroci FP: ${[...setFp].join(' | ')}`)
    if ('bloccato' in aree) { righe.push(`  WS bloccata: ${aree.bloccato.join('; ')}`); continue }
    const uf = ufDaBordi(aree.bordi, x => serieDi.get(x.toUpperCase()) ?? null, righeIncroci, aree.soloUfUniforme)
    const setWs = new Set(uf.incroci.map(i => `${chiaveIncrocio(i.codici, i.binario)} (${i.uf})`))
    righe.push(`  incroci WS: ${[...setWs].join(' | ')}${uf.motivi.length ? ` · motivi: ${uf.motivi.join('; ')}` : ''}`)
    const stessiIncroci = setFp.size === setWs.size && [...setFp].every(x => setWs.has(x))
    righe.push(`  WS: Ag ${aree.ag} (${pct(scarto(aree.ag, fp.ag))}) Af ${aree.af} (${pct(scarto(aree.af, fp.af))}) Lg ${aree.lg}` +
      `${fp.lg > 0 ? ` (${pct(scarto(aree.lg, fp.lg))})` : ' (FP senza perimetro)'} Uf ${uf.uf === null ? 'n/d' : arrotonda(uf.uf, 4)}`)
    if (uf.uf === null) continue
    // Psi e perimetro come FP: se FP non ha il perimetro (Psi 0) il termine vale 0 anche qui.
    const uw = calcolaUw({ ag: aree.ag, ap: aree.ap, af: aree.af, lg: fp.lg > 0 ? aree.lg : 0, lp: 0, ug: fp.ug, up: 0, uf: uf.uf, psiG: fp.psi, psiP: 0 }).uw
    confrontate++
    const uguale = uw === fp.uw
    if (uguale) identiche++
    righe.push(`  Uw WS ${uw} · FP ${fp.uw} · ${uguale ? 'UGUALE' : 'DIVERSO'} · incroci ${stessiIncroci ? 'uguali' : 'DIVERSI'}`)
  } catch (e) {
    righe.push(`${titolo}: errore ${e instanceof Error ? e.message : String(e)}`)
  }
}
await db.chiudi()

const riepilogo = `${calcoli.length} voci con calcolo FP, ${confrontate} confrontate, ${identiche} identiche al centesimo`
mkdirSync(USCITA, { recursive: true })
const uscita = join(USCITA, `trasmittanza-${new Date().toISOString().slice(0, 10)}.txt`)
writeFileSync(uscita, `${riepilogo}\n${righe.join('\n')}\n`)
console.log(riepilogo)
console.log(`Report: ${uscita}`)
