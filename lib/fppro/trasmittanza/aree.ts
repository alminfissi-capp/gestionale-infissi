/**
 * Superfici (Ag, Ap, Af), perimetri (Lg, Lp) e sezioni di una voce per la trasmittanza, dalla
 * geometria vera: sezioni DXF dei profili e accostamenti disegnati da FP PRO. Mai le larghezze
 * predefinite: un profilo senza sezione blocca la voce.
 */
import type { SezioneProfilo } from '../dxf-sezione'
import type { NodoStruttura } from '../strutture-xml'
import { applicaAccostamenti, sceltaAccostamenti } from '../calcolo/accostamenti'
import { LARGHEZZE_PREDEFINITE, pezziECampi, type BordoSezione } from '../calcolo/geometria'
import { alberoDellaVoce, codiceDaDxf, type InputVoce } from '../calcolo/voce'
import { arrotonda } from './formula'

export interface AreeVoce {
  ag: number; ap: number; af: number; lg: number; lp: number
  bordi: BordoSezione[]
  vetri: number; pannelli: number
  avvisi: string[]
}
export type EsitoAree = AreeVoce | { bloccato: string[] }

type InputAree = Pick<InputVoce, 'albero' | 'telai' | 'anta' | 'L' | 'H' | 'L0' | 'H0' | 'quote' | 'accostamenti' | 'pannelliScelti'>

/**
 * Parte del vetro che FP PRO conta in vista, per lato: Ag = somma di (vetro - 2 x 15) x (vetro - 2 x 15)
 * sulle misure del vetro tagliato. Verificato al millesimo su 7 voci calcolate in FP PRO (105-2024:
 * 2 ante, 1 anta, anta + fisso, porta con sopraluce; serie AL_62UP, vetro 33.1/22/33.1).
 * DEDOTTO dai calcoli salvati: in FP PRO non e' scritto da nessuna parte che si sia trovata (database,
 * DXF di profili e vetri, NOD, configurazioni). Da riverificare su altre serie e altri vetri.
 */
export const INCASSO_VETRO_FP = 15

/** Ag (m²) e Lg (m) dei vetri dalle misure di taglio, come FP PRO; Lg sulla stessa parte in vista (UNI EN ISO 10077-1). */
export function areaVetroFp(vetri: { l: number; h: number }[]): { ag: number; lg: number } {
  let ag = 0, lg = 0
  for (const v of vetri) {
    const l = v.l - 2 * INCASSO_VETRO_FP
    const h = v.h - 2 * INCASSO_VETRO_FP
    ag += l * h
    lg += 2 * (l + h)
  }
  return { ag: arrotonda(ag / 1e6, 6), lg: arrotonda(lg / 1000, 6) }
}

const tutti = (nodi: NodoStruttura[]): NodoStruttura[] => nodi.flatMap(n => [n, ...tutti(n.figli)])
const RIEMPIMENTI = new Set([8510, 8500])
const RIPORTI = new Set([8150, 8210, 8240, 8250])

export function areeVoce(input: InputAree, sezione: (codice: string) => SezioneProfilo | null): EsitoAree {
  const scelto = alberoDellaVoce(input)
  const nodi = tutti(scelto)
  const motivi: string[] = []

  const codici = [...new Set(nodi.flatMap(n => n.pezzi.filter(p => p.dxf && !RIEMPIMENTI.has(p.tipo)).map(p => codiceDaDxf(p.dxf))))]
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
  if (conAnte && !variante) motivi.push('Struttura mai calcolata in FP PRO: calcolarla una volta in FP')
  // Un telaio o un'anta diversi spostano le ante (accostamenti.ts): per la trasmittanza solo la variante esatta.
  if (conAnte && variante && !variante.esatta) {
    motivi.push('Questa combinazione di profili non e\' mai stata calcolata in FP PRO: calcolarla una volta in FP')
  }
  if (motivi.length > 0) return { bloccato: [...new Set(motivi)] }

  const albero = variante ? applicaAccostamenti(scelto, variante.nodi) : scelto
  // Ogni nodo anta deve avere le ante accostate da FP PRO: senza, pezziECampi le stimerebbe.
  const senzaAccostamento = tutti(albero).filter(n => (n.tipo === 8610 || n.tipo === 8620) && !n.accostamento?.ante)
  if (senzaAccostamento.length > 0) {
    return { bloccato: ['Ante senza accostamenti di FP PRO in questa struttura: ricalcolarla una volta in FP'] }
  }
  const geo = pezziECampi(albero, input, LARGHEZZE_PREDEFINITE, dxf => sezione(codiceDaDxf(dxf)))
  if (geo.bordiNonCollocati.length > 0) {
    return { bloccato: geo.bordiNonCollocati.map(c => `Profilo ${c} in una posizione non ancora gestita per la trasmittanza`) }
  }

  const pannello = (c: (typeof geo.campi)[number]) => c.tipo === 'pannello' || Boolean(input.pannelliScelti?.[c.codiceNodo])
  // Pannelli: come FP PRO ne conta l'area non e' ancora verificato su un calcolo salvato.
  if (geo.campi.some(pannello)) {
    return { bloccato: ['Voce con pannelli: l\'area del pannello come la conta FP PRO non e\' ancora verificata'] }
  }
  // Vetri dalle misure di taglio (mai la zona fra i profili): Af = L x H - Ag, come FP PRO.
  const { ag, lg } = areaVetroFp(geo.campi)
  return {
    ag, ap: 0, af: arrotonda(input.L * input.H / 1e6 - ag, 6), lg, lp: 0,
    bordi: geo.bordi, vetri: geo.campi.length, pannelli: 0, avvisi: [],
  }
}
