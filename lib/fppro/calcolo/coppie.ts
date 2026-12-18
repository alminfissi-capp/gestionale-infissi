// Accostamenti per coppia di profili: una combinazione mai calcolata in FP PRO si compone dalle
// coppie gia' viste nelle commesse (o dai NOD), come fa FP PRO, che accosta i profili a due a due.
//
// Verificato sui jobrecord di FP PRO (2026-12-18):
// - anta battente: la distanza dal bordo della zona dipende solo dal profilo che delimita la zona
//   (telaio o divisione) e dal profilo dell'anta su quel lato; e' il campo 217 del record NOD della
//   coppia (UP61802 + UP61877 = 11,812 -> 11,81 nelle commesse, UP61821 + UP61851 = 11,512 -> 11,51);
// - vetro nell'anta: larghezza dell'anta - larghezza del vetro - NOD(profilo che tiene il vetro, vetro)
//   dei due lati e' costante per profilo d'anta, con qualunque vetro e qualunque fermavetro
//   (UP61851 56 su 9 vetri, UP61877 103 con PL1411/1414/1418/1421, UP61878 147 con 5 fermavetri).
// Le ante scorrevoli no: FP PRO non scrive dove le mette (RealX assente nel JOB).
//
// Usato dal ponte (impara dalle commesse) e dalla trasmittanza (compone): solo import gia' copiati.
import type { AccostamentoNodo, NodoStruttura, PezzoStruttura } from '../strutture-xml'
import type { SezioneProfilo } from '../dxf-sezione'
import { pezziECampi, type Larghezze, type Lato } from './geometria'

/** chiave -> valore (al centesimo, come stringa) -> quante voci calcolate lo hanno */
export type DizionarioCoppie = Record<string, Record<string, number>>
/** Valore del campo 217 nel record NOD della coppia (DXF con cartella): null se manca, ambiguo se doppioni diversi */
export type CercaNodCoppia = (a: string, b: string) => { valore: number } | { ambiguo: number[] } | null

/** Nome della riga di fp_accostamenti che porta il dizionario (nessuna struttura si chiama cosi') */
export const RIGA_COPPIE = '#coppie'

const RIPORTI = new Set([8150, 8210, 8240, 8250])
const RIEMPIMENTI = new Set([8510, 8500])
const FERMAVETRI = new Set([8180, 8270])
// Divisioni dentro un'anta: traverso, montante, divisione senza profilo, traversino (8110)
const DIVISIONI = new Set([8010, 8060, 8070, 8110])
const VETRO = 8510
/**
 * Profili aggiunti (8781, 8782: es. 1121, ES0640) che spostano le zone e che la geometria non tratta:
 * nel lascia-fuori sui jobrecord le ante risultavano spostate di 20-28 mm. Queste strutture non si compongono.
 */
const NODI_NON_COMPONIBILI = new Set([8781, 8782])
const tondo = (v: number) => Math.round(v * 100) / 100
/** Valori della stessa coppia entro questa differenza (mm) contano come uno */
export const TOLLERANZA_COPPIE = 0.1
const codice = (dxf: string) => dxf.slice(Math.max(dxf.lastIndexOf('\\'), dxf.lastIndexOf('/')) + 1).replace(/\.dxf$/i, '').toUpperCase()

type Catena = { codici: string[]; divisione: number }
/** Profilo (o profili della divisione) che delimita la zona su un lato */
const bordo = (c: Catena | undefined): string => {
  if (!c) return '?'
  if (c.divisione > 0) return 'D:' + c.codici.slice(-c.divisione).map(x => x.toUpperCase()).join('+')
  return c.codici.at(-1)?.toUpperCase() ?? '-'
}

/** Pezzi dell'anta i (sinistra, alto, destra, basso; 3 pezzi = senza basso, sopra lo zoccolo) */
function pezziAnta(n: NodoStruttura, i: number): Partial<Record<Lato, PezzoStruttura>> {
  const propri = n.pezzi.filter(p => p.indice === i && p.dxf && !RIEMPIMENTI.has(p.tipo) && !RIPORTI.has(p.tipo))
  const ordine: Lato[] = propri.length === 3 ? ['sinistra', 'alto', 'destra'] : ['sinistra', 'alto', 'destra', 'basso']
  if (propri.length < 3) return {}
  return Object.fromEntries(ordine.map((l, j) => [l, propri[j]]).filter(([, p]) => p)) as Partial<Record<Lato, PezzoStruttura>>
}

export const chiaveAnta = (bordoZona: string, anta: string) => `A|${bordoZona}|${anta}`
const chiaveFuga = (n: NodoStruttura, k: number) => {
  const a = pezziAnta(n, 0), b = pezziAnta(n, 1)
  const rip = n.pezzi.filter(p => RIPORTI.has(p.tipo)).map(p => codice(p.dxf)).sort().join('+') || '-'
  return `F|${a.destra ? codice(a.destra.dxf) : '-'}|${rip}|${b.sinistra ? codice(b.sinistra.dxf) : '-'}|${k}`
}
const chiaveLuce = (asse: 'v' | 'h', p1: PezzoStruttura, p2: PezzoStruttura) => `S|${asse}|${codice(p1.dxf)}/${codice(p2.dxf)}`

interface LatoAnta { lato: Lato; bordo: string; anta: PezzoStruttura | undefined; bordoDxf: string | null }

/** Per ogni anta battente: i quattro lati con il profilo che delimita la zona e il profilo dell'anta. */
function latiAnte(albero: NodoStruttura[], catene: Record<number, Record<Lato, Catena>>, tutti: NodoStruttura[]) {
  const dxfDi = new Map<string, string>()
  for (const n of tutti) for (const p of n.pezzi) if (p.dxf) dxfDi.set(codice(p.dxf), p.dxf)
  void albero
  return tutti.filter(n => n.tipo === 8610).map(n => {
    const cat = catene[n.codice]
    const k = Math.max(1, n.elementi)
    const prima = pezziAnta(n, 0), ultima = pezziAnta(n, k - 1)
    const lato = (l: Lato, anta: PezzoStruttura | undefined): LatoAnta => {
      const b = bordo(cat?.[l])
      const singolo = b.startsWith('D:') ? (b.includes('+') ? null : b.slice(2)) : (b === '-' || b === '?' ? null : b)
      return { lato: l, bordo: b, anta, bordoDxf: singolo ? dxfDi.get(singolo) ?? null : null }
    }
    return {
      nodo: n, k,
      lati: { sx: lato('sinistra', prima.sinistra), dx: lato('destra', ultima.destra), alto: lato('alto', prima.alto), basso: lato('basso', prima.basso) },
    }
  })
}

/** Nodi con un riempimento dentro un'anta: l'anta, l'indice e i fermavetri incontrati scendendo. */
function vetriNelleAnte(albero: NodoStruttura[]) {
  const out: { nodo: NodoStruttura; anta: NodoStruttura; indice: number; fermavetri: PezzoStruttura[]; diviso: boolean }[] = []
  const visita = (n: NodoStruttura, anta: { nodo: NodoStruttura; indice: number } | null, fv: PezzoStruttura[], diviso: boolean) => {
    const fermavetri = [...fv, ...n.pezzi.filter(p => p.dxf && FERMAVETRI.has(p.tipo))]
    if (anta && n.pezzi.some(p => RIEMPIMENTI.has(p.tipo))) out.push({ nodo: n, anta: anta.nodo, indice: anta.indice, fermavetri, diviso })
    if (n.tipo === 8610 || n.tipo === 8620) {
      const k = Math.max(1, n.elementi)
      n.figli.forEach((f, i) => visita(f, { nodo: n, indice: Math.min(i, k - 1) }, [], false))
    } else n.figli.forEach(f => visita(f, anta, fermavetri, diviso || DIVISIONI.has(n.tipo)))
  }
  albero.forEach(n => visita(n, null, [], false))
  return out
}

/** Profilo che tiene il vetro su un lato: il fermavetro di quel lato, altrimenti il pezzo dell'anta. */
const tieneIlVetro = (fermavetri: PezzoStruttura[], anta: Partial<Record<Lato, PezzoStruttura>>, l: Lato): PezzoStruttura | undefined => {
  if (fermavetri.length === 0) return anta[l]
  const j = ['sinistra', 'alto', 'destra', 'basso'].indexOf(l)
  return fermavetri[Math.min(j, fermavetri.length - 1)]
}

const ASSI = [['v', 'sinistra', 'destra'], ['h', 'basso', 'alto']] as const

interface Rett { x0: number; y0: number; x1: number; y1: number }
const rettangolo = (pezzi: PezzoStruttura[]): Rett | null => {
  const r = pezzi.map(p => p.reale)
  if (r.length === 0 || r.some(x => x === undefined)) return null
  const q = r as NonNullable<PezzoStruttura['reale']>[]
  return { x0: Math.min(...q.map(p => p.x)), x1: Math.max(...q.map(p => p.x + p.l)), y0: Math.min(...q.map(p => p.y - p.h)), y1: Math.max(...q.map(p => p.y)) }
}
const tuttiNodi = (n: NodoStruttura[]): NodoStruttura[] => n.flatMap(x => [x, ...tuttiNodi(x.figli)])

/**
 * Coppie di una voce calcolata da FP PRO (albero del jobrecord, con le posizioni reali dei pezzi) e dei
 * suoi accostamenti (accostamentiDaCampione): [chiave, valore].
 */
export function coppieDaCampione(
  albero: NodoStruttura[], nodi: Record<string, AccostamentoNodo>,
  misure: { L: number; H: number }, larghezze: Larghezze, sezione: (dxf: string) => SezioneProfilo | null,
  nodVetro: (profilo: string, vetro: string) => number | null,
): [string, number][] {
  const out: [string, number][] = []
  const tutti = tuttiNodi(albero)
  const { catene } = pezziECampi(albero, { ...misure, L0: misure.L, H0: misure.H, quote: {} }, larghezze, sezione)
  for (const a of latiAnte(albero, catene, tutti)) {
    const acc = nodi[String(a.nodo.codice)]?.ante
    if (!acc) continue
    for (const [nome, l] of Object.entries(a.lati)) {
      if (!l.bordo.startsWith('?')) out.push([chiaveAnta(l.bordo, l.anta ? codice(l.anta.dxf) : '-'), acc[nome as 'sx' | 'dx' | 'alto' | 'basso']])
    }
    if (a.k > 1) out.push([chiaveFuga(a.nodo, a.k), acc.fuga])
  }
  for (const v of vetriNelleAnte(albero)) {
    if (v.anta.tipo !== 8610 || v.diviso) continue
    const vetro = v.nodo.pezzi.find(p => p.tipo === VETRO && p.reale)
    const pezzi = pezziAnta(v.anta, v.indice)
    const anta = rettangolo(Object.values(pezzi))
    if (!vetro?.reale || !anta) continue
    for (const [asse, l1, l2] of ASSI) {
      const p1 = pezzi[l1], p2 = pezzi[l2], h1 = tieneIlVetro(v.fermavetri, pezzi, l1), h2 = tieneIlVetro(v.fermavetri, pezzi, l2)
      if (!p1 || !p2 || !h1 || !h2) continue
      const v1 = nodVetro(h1.dxf, vetro.dxf), v2 = nodVetro(h2.dxf, vetro.dxf)
      if (v1 === null || v2 === null) continue
      const misuraAnta = asse === 'v' ? anta.x1 - anta.x0 : anta.y1 - anta.y0
      const misuraVetro = asse === 'v' ? vetro.reale.l : vetro.reale.h
      out.push([chiaveLuce(asse, p1, p2), tondo(misuraAnta - misuraVetro - v1 - v2)])
    }
  }
  return out
}

/** Aggiunge le coppie di una voce al dizionario. */
export function aggiungiCoppie(diz: DizionarioCoppie, coppie: [string, number][]): void {
  for (const [k, v] of coppie) {
    const s = String(tondo(v))
    diz[k] = diz[k] ?? {}
    diz[k][s] = (diz[k][s] ?? 0) + 1
  }
}

type Esito = { valore: number } | { manca: string }

/**
 * Accostamenti di una combinazione mai calcolata, composti a coppie. Mancanti = coppie mai viste in
 * nessuna commessa ne' nei NOD (o con valori diversi): la voce resta bloccata con quei motivi.
 * Le ante scorrevoli e i vetri divisi dentro un'anta non si compongono.
 */
export function componiAccostamenti(
  albero: NodoStruttura[], misure: { L: number; H: number; L0: number; H0: number; quote: Record<string, number> },
  larghezze: Larghezze, sezione: (dxf: string) => SezioneProfilo | null,
  diz: DizionarioCoppie, nodProfili: CercaNodCoppia, nodVetro: (profilo: string, vetro: string) => { valore: number } | { ambiguo: number[] } | null,
): { nodi: Record<string, AccostamentoNodo> } | { mancanti: string[] } {
  const mancanti: string[] = []
  const tutti = tuttiNodi(albero)
  if (tutti.some(n => n.tipo === 8620)) return { mancanti: ['Scorrevole: le ante scorrevoli non si compongono a coppie'] }
  if (tutti.some(n => NODI_NON_COMPONIBILI.has(n.tipo))) return { mancanti: ['Struttura con profili aggiunti (nodi 8781/8782): non si compone a coppie'] }
  const { catene } = pezziECampi(albero, misure, larghezze, sezione)
  const unico = (k: string): number | 'diversi' | null => {
    const v = diz[k]
    if (!v) return null
    // Valori entro un decimo di millimetro: stesso accostamento (ES4337: 43,8 x 11 e 43,86 x 3), vince il piu' frequente.
    const valori = Object.entries(v).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    const nums = valori.map(([x]) => Number(x))
    if (Math.max(...nums) - Math.min(...nums) > TOLLERANZA_COPPIE) return 'diversi'
    if (valori.length > 1 && valori[0][1] === valori[1][1]) return 'diversi'
    return nums[0]
  }
  const nodi: Record<string, AccostamentoNodo> = {}
  for (const a of latiAnte(albero, catene, tutti)) {
    const valore = (l: LatoAnta): Esito => {
      const anta = l.anta ? codice(l.anta.dxf) : '-'
      const nome = `${l.bordo.replace(/^D:/, '')} con anta ${l.anta ? anta : 'senza profilo in basso'}`
      const k = chiaveAnta(l.bordo, anta)
      const daCommesse = unico(k)
      const nod = l.bordoDxf && l.anta ? nodProfili(l.bordoDxf, l.anta.dxf) : null
      if (typeof daCommesse === 'number') return { valore: daCommesse }
      if (daCommesse === 'diversi') {
        // Valori diversi nelle commesse: vale quello del NOD se e' uno di quelli
        if (nod && 'valore' in nod && diz[k][String(tondo(nod.valore))]) return { valore: tondo(nod.valore) }
        return { manca: `Accostamento ${nome} con valori diversi nelle commesse di FP PRO` }
      }
      if (nod && 'valore' in nod) return { valore: tondo(nod.valore) }
      if (nod) return { manca: `Accostamento ${nome} con valori diversi nei NOD di FP PRO` }
      return { manca: `Profilo ${nome} mai accostati in FP PRO` }
    }
    const e = { sx: valore(a.lati.sx), dx: valore(a.lati.dx), alto: valore(a.lati.alto), basso: valore(a.lati.basso) }
    let fuga: Esito = { valore: 0 }
    if (a.k > 1) {
      const f = unico(chiaveFuga(a.nodo, a.k))
      fuga = typeof f === 'number' ? { valore: f } : { manca: `Fuga fra le ante ${f === 'diversi' ? 'con valori diversi nelle commesse' : 'mai vista nelle commesse'} di FP PRO` }
    }
    const tuttiE = [...Object.values(e), fuga]
    const persi = tuttiE.filter((x): x is { manca: string } => 'manca' in x)
    if (persi.length > 0) { mancanti.push(...persi.map(x => x.manca)); continue }
    const v = (x: Esito) => (x as { valore: number }).valore
    nodi[String(a.nodo.codice)] = { ante: { sx: v(e.sx), dx: v(e.dx), alto: v(e.alto), basso: v(e.basso), fuga: v(fuga) } }
  }
  if (mancanti.length > 0) return { mancanti: [...new Set(mancanti)] }

  // Vetri: dalle ante accostate, con la costante di luce del profilo d'anta e i NOD del vetro.
  const conAnte = structuredClone(albero)
  for (const n of tuttiNodi(conAnte)) { const x = nodi[String(n.codice)]; if (x) n.accostamento = x }
  const geo = pezziECampi(conAnte, misure, larghezze, sezione)
  for (const v of vetriNelleAnte(albero)) {
    const vetro = v.nodo.pezzi.find(p => p.tipo === VETRO)
    if (!vetro) continue
    if (v.diviso) { mancanti.push('Vetro diviso dentro un\'anta: non si compone a coppie'); continue }
    const zonaAnta = geo.ante.find(x => x.nodo === v.anta.codice && x.indice === v.indice)?.zona
    const zona = geo.zone[v.nodo.codice]
    const pezzi = pezziAnta(v.anta, v.indice)
    if (!zonaAnta || !zona) { mancanti.push('Anta o vetro fuori dalla struttura'); continue }
    const acc: { l?: number; h?: number } = {}
    for (const [asse, l1, l2] of ASSI) {
      const p1 = pezzi[l1], p2 = pezzi[l2], h1 = tieneIlVetro(v.fermavetri, pezzi, l1), h2 = tieneIlVetro(v.fermavetri, pezzi, l2)
      if (!p1 || !p2 || !h1 || !h2) { mancanti.push('Anta sopra uno zoccolo: il vetro non si compone a coppie'); continue }
      const s = unico(chiaveLuce(asse, p1, p2))
      if (typeof s !== 'number') {
        mancanti.push(`Luce dell'anta ${codice(p1.dxf)}${p1.dxf === p2.dxf ? '' : '/' + codice(p2.dxf)} ${s === 'diversi' ? 'con valori diversi nelle commesse' : 'mai vista nelle commesse'} di FP PRO`)
        continue
      }
      const n1 = nodVetro(h1.dxf, vetro.dxf), n2 = nodVetro(h2.dxf, vetro.dxf)
      const nv = [[h1, n1], [h2, n2]] as const
      const errore = nv.find(([, x]) => !x || !('valore' in x))
      if (errore) {
        mancanti.push(`Coppia ${codice(errore[0].dxf)} + vetro ${codice(vetro.dxf)} ${errore[1] ? 'con valori diversi' : 'assente'} nei NOD di FP PRO`)
        continue
      }
      const somma = nv.reduce((t, [, x]) => t + (x as { valore: number }).valore, 0)
      const misuraAnta = asse === 'v' ? zonaAnta.x1 - zonaAnta.x0 : zonaAnta.y1 - zonaAnta.y0
      const misuraZona = asse === 'v' ? zona.L : zona.H
      acc[asse === 'v' ? 'l' : 'h'] = tondo(misuraZona - (misuraAnta - s - somma))
    }
    if (acc.l !== undefined && acc.h !== undefined) {
      const k = String(v.nodo.codice)
      nodi[k] = { ...nodi[k], riempimento: { l: acc.l, h: acc.h } }
    }
  }
  if (mancanti.length > 0) return { mancanti: [...new Set(mancanti)] }
  return { nodi }
}
