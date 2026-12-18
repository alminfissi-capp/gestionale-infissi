/**
 * Superfici (Ag, Ap, Af), perimetri (Lg, Lp) e sezioni di una voce per la trasmittanza, dalla
 * geometria vera: sezioni DXF dei profili e accostamenti disegnati da FP PRO. Mai le larghezze
 * predefinite: un profilo senza sezione blocca la voce.
 */
import type { SezioneProfilo } from '../dxf-sezione'
import type { NodoStruttura } from '../strutture-xml'
import { applicaAccostamenti, sceltaAccostamenti } from '../calcolo/accostamenti'
import { componiAccostamenti, type CercaNodCoppia, type DizionarioCoppie } from '../calcolo/coppie'
import { applicaFermavetri, type RegoleFermavetri } from '../calcolo/fermavetri'
import { LARGHEZZE_PREDEFINITE, pezziECampi, type BordoSezione } from '../calcolo/geometria'
import { alberoDellaVoce, codiceDaDxf, type InputVoce } from '../calcolo/voce'
import { arrotonda } from './formula'
import { areePerBordo, type Rett } from './pesi-uf'

/** Sezione con la sua parte dell'Af (m²) come la pesa FP PRO (pesi-uf.ts) */
export type BordoPesato = BordoSezione & { area: number }

export interface AreeVoce {
  ag: number; ap: number; af: number; lg: number; lp: number
  bordi: BordoPesato[]
  vetri: number; pannelli: number
  avvisi: string[]
  /**
   * Posizioni dei profili non scritte da FP (ante scorrevoli) o lati dedotti (bilico): la pesatura dell'Uf
   * non e' verificabile, quindi la voce vale solo se tutti gli incroci hanno lo stesso Uf. Qui il motivo.
   */
  soloUfUniforme?: string
}
export type EsitoAree = AreeVoce | { bloccato: string[] }

type InputAree = Pick<InputVoce, 'albero' | 'telai' | 'anta' | 'L' | 'H' | 'L0' | 'H0' | 'quote' | 'accostamenti' | 'pannelliScelti'> & {
  /** codice nodo del riempimento -> codice del vetro scelto in cantiere (assente = come la struttura) */
  vetriScelti?: Record<string, string>
  /**
   * Coppie di profili imparate dalle commesse (riga #coppie) e NOD profilo + profilo: una combinazione
   * mai calcolata in FP PRO si compone a coppie (calcolo/coppie.ts). Assente = solo la variante esatta.
   */
  coppie?: { dizionario: DizionarioCoppie; nodProfili: CercaNodCoppia }
  /**
   * Regole dei fermavetri di FP PRO (riga #fermavetri) e spessori dei vetri (codice maiuscolo -> mm):
   * con un vetro scelto in cantiere il fermavetro diventa quello della regola (calcolo/fermavetri.ts).
   */
  fermavetri?: { regole: RegoleFermavetri; spessori: Record<string, number> }
}

/** Avviso sulle voci composte a coppie: il certificato lo riporta nella pagina della trasmittanza */
export const AVVISO_COMPOSTA = 'Combinazione mai calcolata in FP PRO: ante e vetri accostati a coppie di profili (NOD e commesse di FP PRO)'

/** Valore NOD di una coppia profilo + riempimento (percorsi DXF come in FP PRO): nod.ts/valoreNod */
export type CercaNod = (profilo: string, riempimento: string) => { valore: number } | { ambiguo: number[] } | null

/**
 * Vetro sopra il profilo (valore NOD positivo, ante PLANET CVI): FP PRO conta in vista il vetro tagliato
 * meno 15 mm per lato. Verificato su 5 voci (105-2024, AL_62UP CVI). DEDOTTO: in FP PRO non e' scritto da
 * nessuna parte che si sia trovata. Col valore negativo (vetro dentro il profilo) vale invece la luce del NOD.
 */
export const INCASSO_VETRO_FP = 15

/**
 * In FP PRO il fermavetro va con lo spessore del vetro (PL1425 24,5 mm col vetro da 26, PL1418 17 mm col
 * 33.1_22_33.1S). Con la regola di FP PRO (calcolo/fermavetri.ts) il fermavetro si sceglie da solo; questo
 * suggerimento resta per i vetri senza regola (gruppo, spessore o spazio utile non trovati).
 */
export const SUGGERIMENTO_FERMAVETRO = ': in FP PRO il fermavetro va scelto secondo lo spessore del vetro, controllare fermavetro e vetro della voce'

/**
 * Ag e Lg di un vetro come FP PRO (mm² e mm). vetro = misure di taglio col vetro della struttura;
 * nodStruttura / nodScelto = valore NOD del profilo che lo tiene col vetro della struttura e con quello
 * scelto. La luce non cambia col vetro (luce = vetro + 2 x valore); il vetro scelto si taglia sulla luce.
 * Lg = perimetro della luce; Ag = area della luce, o vetro meno INCASSO_VETRO_FP per lato se il vetro sta
 * sopra il profilo. Verificato su 13 voci calcolate in FP PRO con Psi (105-2024).
 */
export function misureVetroFp(vetro: { l: number; h: number }, nodStruttura: number, nodScelto: number): { ag: number; lg: number; luceL: number; luceH: number } {
  const luceL = vetro.l + 2 * nodStruttura
  const luceH = vetro.h + 2 * nodStruttura
  const tagliatoL = luceL - 2 * nodScelto
  const tagliatoH = luceH - 2 * nodScelto
  const ag = nodScelto < 0 ? luceL * luceH : (tagliatoL - 2 * INCASSO_VETRO_FP) * (tagliatoH - 2 * INCASSO_VETRO_FP)
  return { ag, lg: 2 * (luceL + luceH), luceL, luceH }
}

const tutti = (nodi: NodoStruttura[]): NodoStruttura[] => nodi.flatMap(n => [n, ...tutti(n.figli)])
const RIEMPIMENTI = new Set([8510, 8500])
const RIPORTI = new Set([8150, 8210, 8240, 8250])
const FERMAVETRI = new Set([8180, 8270])

/**
 * Profili che tengono il riempimento del nodo: il fermavetro (nel nodo o in un nodo fermavetro sopra),
 * altrimenti i profili dell'anta che lo contiene. Null se il vetro sta nel telaio o fra traversi senza
 * fermavetro: quel caso non e' ancora verificato su FP PRO.
 */
export function profiliCheTengonoIlVetro(albero: NodoStruttura[], codiceNodo: string): string[] | null {
  const cerca = (nodi: NodoStruttura[], catena: { nodo: NodoStruttura; figlio: number }[]): { nodo: NodoStruttura; figlio: number }[] | null => {
    for (let i = 0; i < nodi.length; i++) {
      const n = nodi[i]
      if (String(n.codice) === codiceNodo) return [...catena, { nodo: n, figlio: -1 }]
      const r = cerca(n.figli, [...catena, { nodo: n, figlio: i }])
      if (r) return r
    }
    return null
  }
  const catena = cerca(albero, [])
  if (!catena) return null
  const dxfDi = (pezzi: NodoStruttura['pezzi']) => [...new Set(pezzi.map(p => p.dxf.toUpperCase()))]
  for (let j = catena.length - 1; j >= 0; j--) {
    const { nodo, figlio } = catena[j]
    const fermavetri = nodo.pezzi.filter(p => p.dxf && FERMAVETRI.has(p.tipo))
    if (fermavetri.length > 0) return dxfDi(fermavetri)
    if (nodo.tipo === 8610 || nodo.tipo === 8620) {
      const indice = Math.min(Math.max(0, figlio), Math.max(1, nodo.elementi) - 1)
      const anta = nodo.pezzi.filter(p => p.dxf && p.indice === indice && !RIEMPIMENTI.has(p.tipo) && !RIPORTI.has(p.tipo))
      return anta.length > 0 ? dxfDi(anta) : null
    }
    if (nodo.tipo === 8600) return null
  }
  return null
}

/** Coppie [fermavetro della struttura, fermavetro della regola] cambiate dalla regola dei fermavetri */
function fermavetriCambiati(prima: NodoStruttura[], dopo: NodoStruttura[]): [string, string][] {
  const a = tutti(prima).flatMap(n => n.pezzi), b = tutti(dopo).flatMap(n => n.pezzi)
  const coppie = new Set<string>()
  a.forEach((p, i) => { if (b[i] && p.dxf.toUpperCase() !== b[i].dxf.toUpperCase()) coppie.add(`${p.dxf}|${b[i].dxf}`) })
  return [...coppie].map(c => c.split('|') as [string, string])
}

export function areeVoce(input: InputAree, sezione: (codice: string) => SezioneProfilo | null, nod: CercaNod): EsitoAree {
  const struttura = alberoDellaVoce(input)
  // Il fermavetro va con lo spessore del vetro scelto, come in FP PRO.
  const scelto = applicaFermavetri(struttura, input.vetriScelti, input.fermavetri?.spessori ?? {}, input.fermavetri?.regole ?? null)
  const nodi = tutti(scelto)
  const motivi: string[] = []
  const cambiati = fermavetriCambiati(struttura, scelto)

  // Il riporto di un'anta scorrevole non entra ne' nell'Af (L x H - Ag) ne' nella pesatura (scorrevoli solo
  // con Uf tutti uguali): la sua vista non serve. PL6013 (SLIDE60) ha nel DXF punti HC invece di VC.
  const serveSezione = (n: NodoStruttura, p: NodoStruttura['pezzi'][number]) => !(n.tipo === 8620 && RIPORTI.has(p.tipo))
  const codici = [...new Set(nodi.flatMap(n => n.pezzi.filter(p => p.dxf && !RIEMPIMENTI.has(p.tipo) && serveSezione(n, p)).map(p => codiceDaDxf(p.dxf))))]
  for (const c of codici) if (!sezione(c)) motivi.push(`Manca la sezione DXF di ${c}`)
  if (nodi.some(n => n.tipo === 8290)) motivi.push('Monoblocco con cassonetto: non gestito nei certificati')

  // Niente stime: ogni anta ha i suoi profili, ogni zoccolo il suo profilo.
  for (const n of nodi) {
    if (n.tipo === 8610 || n.tipo === 8620) {
      const k = Math.max(1, n.elementi)
      for (let i = 0; i < k; i++) {
        if (!n.pezzi.some(p => p.indice === i && p.dxf && !RIEMPIMENTI.has(p.tipo) && !RIPORTI.has(p.tipo))) {
          motivi.push(`Anta ${i + 1} senza profili nella struttura: aprirla e risalvarla in FP PRO`)
        }
      }
    }
    if (n.tipo === 8120 && !n.pezzi.some(p => p.dxf && !RIEMPIMENTI.has(p.tipo))) motivi.push('Zoccolo senza profilo nella struttura')
  }

  const conAnte = nodi.some(n => n.tipo === 8610 || n.tipo === 8620)
  const variante = sceltaAccostamenti(scelto, input.accostamenti)
  if (motivi.length > 0) return { bloccato: [...new Set(motivi)] }
  // Un telaio o un'anta diversi spostano le ante (accostamenti.ts): vale la variante esatta, altrimenti
  // gli accostamenti si compongono a coppie di profili come fa FP PRO (calcolo/coppie.ts).
  let accostamenti = variante?.esatta ? variante.nodi : null
  const avvisi: string[] = cambiati.map(([da, a]) => `Fermavetro ${codiceDaDxf(a)} al posto di ${codiceDaDxf(da)}: in FP PRO il fermavetro va con lo spessore del vetro scelto`)
  if (conAnte && !accostamenti) {
    const composti = input.coppie
      ? componiAccostamenti(scelto, input, LARGHEZZE_PREDEFINITE, dxf => sezione(codiceDaDxf(dxf)), input.coppie.dizionario, input.coppie.nodProfili, nod,
        k => (input.vetriScelti?.[k] ? `GLASSES\\${input.vetriScelti[k]}.DXF` : undefined))
      : { mancanti: ['coppie di profili non disponibili'] }
    if ('mancanti' in composti) {
      // Il fermavetro e' gia' quello della regola: il suggerimento di cambiarlo non serve.
      const regola = cambiati.map(([, a]) => codiceDaDxf(a))
      const spiega = (m: string) => regola.some(c => m.startsWith(`Coppia ${c} + vetro`))
        ? m.replace(/^Coppia (\S+) /, 'Coppia $1 (fermavetro della regola di FP PRO per lo spessore del vetro) ').replace(SUGGERIMENTO_FERMAVETRO, '')
        : m
      return { bloccato: composti.mancanti.map(m => `Combinazione di profili mai calcolata in FP PRO: ${spiega(m)}`) }
    }
    accostamenti = composti.nodi
    avvisi.push(AVVISO_COMPOSTA)
  }

  const albero = accostamenti ? applicaAccostamenti(scelto, accostamenti) : scelto
  // Ogni anta battente deve avere le ante accostate da FP PRO: senza, pezziECampi le stimerebbe.
  // Le ante scorrevoli no: FP non scrive mai dove le mette (RealX assente nel JOB). Le misure dei vetri
  // restano quelle di FP (l'accostamento del vetro e' ricavato sulla stessa stima, che si compensa);
  // la posizione stimata cambia solo la pesatura dell'Uf, quindi si accetta solo con Uf tutti uguali.
  const nodiTutti = tutti(albero)
  const senzaAccostamento = nodiTutti.filter(n => (n.tipo === 8610 || n.tipo === 8620) && !n.accostamento?.ante)
  if (senzaAccostamento.some(n => n.tipo === 8610)) {
    return { bloccato: ['Ante senza accostamenti di FP PRO in questa struttura: ricalcolarla una volta in FP'] }
  }
  const sottoScorrevoli = senzaAccostamento.flatMap(n => tutti(n.figli))
  if (sottoScorrevoli.some(n => n.pezzi.some(p => RIEMPIMENTI.has(p.tipo)) && !n.accostamento?.riempimento)) {
    return { bloccato: ['Vetri dello scorrevole senza misure di FP PRO: ricalcolare la struttura una volta in FP'] }
  }
  const soloUfUniforme = senzaAccostamento.length > 0
    ? 'Scorrevole: FP PRO non salva la posizione delle ante e con incroci di Uf diversi la pesatura non e\' verificabile'
    : nodiTutti.some(n => n.tipo === 8230)
      ? 'Bilico: con incroci di Uf diversi la pesatura dei riporti non e\' ancora verificata su FP PRO'
      : undefined
  const geo = pezziECampi(albero, input, LARGHEZZE_PREDEFINITE, dxf => sezione(codiceDaDxf(dxf)))
  if (geo.bordiNonCollocati.length > 0) {
    return { bloccato: geo.bordiNonCollocati.map(c => `Profilo ${c} in una posizione non ancora gestita per la trasmittanza`) }
  }

  const pannello = (c: (typeof geo.campi)[number]) => c.tipo === 'pannello' || Boolean(input.pannelliScelti?.[c.codiceNodo])
  // Pannelli: come FP PRO ne conta l'area non e' ancora verificato su un calcolo salvato.
  if (geo.campi.some(pannello)) {
    return { bloccato: ['Voce con pannelli: l\'area del pannello come la conta FP PRO non e\' ancora verificata'] }
  }
  // Vetri come FP PRO: luce dal NOD del profilo che tiene il vetro (misureVetroFp). Af = L x H - Ag.
  let agMm = 0, lgMm = 0
  const luci: Rett[] = []
  const daRegola = new Set(cambiati.map(([, a]) => a.toUpperCase()))
  const fermavetri = new Set(nodiTutti.flatMap(n => n.pezzi.filter(p => p.dxf && FERMAVETRI.has(p.tipo)).map(p => p.dxf.toUpperCase())))
  const valore = (profilo: string, vetro: string): number | string => {
    const v = nod(profilo, vetro)
    if (!v) {
      const regola = daRegola.has(profilo.toUpperCase())
      return `Coppia ${codiceDaDxf(profilo)}${regola ? ' (fermavetro della regola di FP PRO per lo spessore del vetro)' : ''} + vetro ${codiceDaDxf(vetro)} assente nei NOD di FP PRO${!regola && fermavetri.has(profilo.toUpperCase()) ? SUGGERIMENTO_FERMAVETRO : ''}`
    }
    if ('ambiguo' in v) return `Coppia ${codiceDaDxf(profilo)} + vetro ${codiceDaDxf(vetro)} con valori diversi nei NOD di FP PRO (${v.ambiguo.join(' / ')})`
    return v.valore
  }
  for (const c of geo.campi) {
    const tengono = profiliCheTengonoIlVetro(albero, c.codiceNodo)
    if (!tengono) { motivi.push('Vetro tenuto dal telaio o da un traverso senza fermavetro: non ancora gestito'); continue }
    // Riferimento: il vetro con cui FP PRO ha misurato la riduzione (commessa o composizione), altrimenti
    // quello della struttura (accostamenti letti prima, strutture senza ante).
    const riferimento = nodiTutti.find(n => String(n.codice) === c.codiceNodo)?.accostamento?.riempimento?.vetro
    const vetroStruttura = (riferimento ?? c.dxf).toUpperCase()
    const scelto = input.vetriScelti?.[c.codiceNodo]
    const vetroScelto = scelto ? `GLASSES\\${scelto}.DXF`.toUpperCase() : vetroStruttura
    const vn = tengono.map(p => valore(p, vetroScelto))
    // Riduzione misurata gia' col vetro scelto (combinazione composta): nessuna differenza da aggiungere.
    // Senza vetro di riferimento la misura e' quella della struttura: col suo vetro e il suo fermavetro.
    const tengonoStruttura = riferimento ? tengono : (profiliCheTengonoIlVetro(struttura, c.codiceNodo) ?? tengono)
    const vs = vetroScelto === vetroStruttura ? vn : tengonoStruttura.map(p => valore(p, vetroStruttura))
    const errori = [...vs, ...vn].filter((x): x is string => typeof x === 'string')
    if (errori.length > 0) { motivi.push(...errori); continue }
    const unico = (l: (number | string)[]) => (new Set(l).size === 1 ? (l[0] as number) : null)
    const ns = unico(vs), nn = unico(vn)
    if (ns === null || nn === null) { motivi.push(`Vetro tenuto da profili con valori NOD diversi (${tengono.map(codiceDaDxf).join(', ')})`); continue }
    const m = misureVetroFp(c, ns, nn)
    agMm += m.ag
    lgMm += m.lg
    // Luce al centro della zona del vetro (le zone sono quelle di FP PRO, accostamenti compresi).
    const cx = (c.zona.x0 + c.zona.x1) / 2, cy = (c.zona.y0 + c.zona.y1) / 2
    luci.push({ x0: cx - m.luceL / 2, x1: cx + m.luceL / 2, y0: cy - m.luceH / 2, y1: cy + m.luceH / 2 })
  }
  if (motivi.length > 0) return { bloccato: [...new Set(motivi)] }
  const pesi = areePerBordo(input.L, input.H, luci, geo.bordi)
  if (!Array.isArray(pesi)) return { bloccato: [pesi.bloccato] }
  const bordi = geo.bordi.map((b, i) => ({ ...b, area: arrotonda(pesi[i] / 1e6, 9) }))
  const ag = arrotonda(agMm / 1e6, 6)
  return {
    ag, ap: 0, af: arrotonda(input.L * input.H / 1e6 - ag, 6), lg: arrotonda(lgMm / 1000, 6), lp: 0,
    bordi, vetri: geo.campi.length, pannelli: 0, avvisi, ...(soloUfUniforme ? { soloUfUniforme } : {}),
  }
}
