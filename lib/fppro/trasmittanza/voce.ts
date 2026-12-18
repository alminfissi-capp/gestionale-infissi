/**
 * Trasmittanza di una voce e riepilogo del rilievo: aree (aree.ts) + Uf degli incroci (incroci.ts)
 * + Ug scritto a mano + Psi dalla tabella FP. Raccoglie tutti i motivi di blocco, non solo il primo.
 */
import type { BordoPesato, EsitoAree } from './aree'
import { calcolaUw, psiVetro, type Grandezze, type ParametriVetro, type RigaPsi } from './formula'
import { cercaUf, type RigaIncrocio } from './incroci'
import type { ParametriRilievoT } from './parametri'

export interface IncrocioUsato { codici: string[]; binario: number; uf: number; origine: 'incrocio' | 'serie'; area: number }

export type EsitoVoceTrasmittanza =
  | { ok: true; grandezze: Grandezze; numeratore: number; denominatore: number; uw: number; incroci: IncrocioUsato[]; avvisi: string[] }
  | { ok: false; motivi: string[] }

export function calcolaTrasmittanzaVoce(a: {
  aree: EsitoAree
  /** Serie FP di un codice profilo (per la ricerca dell'incrocio) */
  serieDi: (codice: string) => string | null
  materiale: number | null
  parametri: ParametriVetro | null
  incroci: RigaIncrocio[]
  psi: RigaPsi[]
}): EsitoVoceTrasmittanza {
  const motivi: string[] = []
  const avvisi: string[] = []
  if ('bloccato' in a.aree) motivi.push(...a.aree.bloccato)
  if (!a.parametri) motivi.push('Ug mancante: scrivere l\'Ug della vetrocamera')
  if (!a.materiale) motivi.push('Materiale della serie non impostato in FP PRO')

  let psiG: number | null = null
  if (a.parametri && a.materiale) {
    psiG = psiVetro(a.psi, a.materiale, a.parametri.bassoEmissivo, a.parametri.canalinaCalda)
    if (psiG === null) motivi.push('Psi del vetro non trovato in FP PRO per questo materiale, basso emissivo e canalina')
  }

  let uf: number | null = null
  let incroci: IncrocioUsato[] = []
  if (!('bloccato' in a.aree)) {
    if (a.aree.pannelli > 0) motivi.push('Voce con pannelli: pannelli non ancora gestiti nei certificati (in FP PRO manca l\'Up)')
    avvisi.push(...a.aree.avvisi)
    const r = ufDaBordi(a.aree.bordi, a.serieDi, a.incroci, a.aree.soloUfUniforme)
    motivi.push(...r.motivi)
    avvisi.push(...r.avvisi)
    uf = r.uf
    incroci = r.incroci
  }

  const unici = [...new Set(motivi)]
  if (unici.length > 0 || 'bloccato' in a.aree || !a.parametri || psiG === null || uf === null) {
    return { ok: false, motivi: unici.length > 0 ? unici : ['Uf dei profili non calcolabile'] }
  }
  const grandezze: Grandezze = {
    ag: a.aree.ag, ap: a.aree.ap, af: a.aree.af, lg: a.aree.lg, lp: a.aree.lp,
    ug: a.parametri.ug, up: 0, uf, psiG, psiP: 0,
  }
  return { ok: true, grandezze, ...calcolaUw(grandezze), incroci, avvisi: [...new Set(avvisi)] }
}

/**
 * Uf medio della voce dalle sue sezioni: Uf di ogni incrocio (come FP) pesato sulla parte dell'Af della
 * sezione, divisa come FP PRO (pesi-uf.ts). Null se un incrocio manca.
 */
export function ufDaBordi(
  bordi: Pick<BordoPesato, 'codici' | 'binario' | 'area'>[], serieDi: (codice: string) => string | null, righe: RigaIncrocio[],
  /** Motivo per cui la voce vale solo con Uf tutti uguali (aree.soloUfUniforme) */
  soloUfUniforme?: string,
): { uf: number | null; incroci: IncrocioUsato[]; motivi: string[]; avvisi: string[] } {
  const motivi: string[] = []
  const avvisi: string[] = []
  const usati = new Map<string, IncrocioUsato>()
  if (bordi.length === 0) motivi.push('Nessuna sezione di profili trovata nella voce')
  for (const b of bordi) {
    const mancaSerie = b.codici.filter(c => !serieDi(c))
    if (mancaSerie.length > 0) { motivi.push(`Serie non trovata per ${mancaSerie.join(', ')}`); continue }
    const e = cercaUf(righe, { profili: b.codici.map(c => ({ serie: serieDi(c)!, codice: c })), binario: b.binario })
    if ('bloccato' in e) { motivi.push(e.bloccato); continue }
    if (e.avviso) avvisi.push(e.avviso)
    const chiave = `${b.codici.join('+')}#${b.binario}`
    const area = b.area
    const prima = usati.get(chiave)
    if (prima) prima.area += area
    else usati.set(chiave, { codici: b.codici, binario: b.binario, uf: e.uf, origine: e.origine, area })
  }
  const incroci = [...usati.values()]
  for (const i of incroci.filter(i => i.origine === 'serie')) avvisi.push(`Uf di serie (nessun incrocio in FP PRO) per ${i.codici.join(' + ')}`)
  if (soloUfUniforme && new Set(incroci.map(i => i.uf)).size > 1) motivi.push(soloUfUniforme)
  const areaTot = incroci.reduce((t, i) => t + i.area, 0)
  if (motivi.length === 0 && !(areaTot > 0)) motivi.push('Sezioni dei profili senza larghezza')
  const uf = motivi.length === 0 ? incroci.reduce((t, i) => t + i.uf * i.area, 0) / areaTot : null
  return { uf, incroci, motivi: [...new Set(motivi)], avvisi }
}

export interface VoceRilievoT { id: string; numero: number; descrizione: string; quantita: number; fp: boolean }

export function riepilogoRilievo(voci: VoceRilievoT[], esiti: Map<string, EsitoVoceTrasmittanza>): {
  calcolate: (VoceRilievoT & { esito: Extract<EsitoVoceTrasmittanza, { ok: true }> })[]
  bloccate: (VoceRilievoT & { motivi: string[] })[]
  nonComprese: VoceRilievoT[]
} {
  const calcolate: (VoceRilievoT & { esito: Extract<EsitoVoceTrasmittanza, { ok: true }> })[] = []
  const bloccate: (VoceRilievoT & { motivi: string[] })[] = []
  const nonComprese: VoceRilievoT[] = []
  for (const v of voci) {
    if (!v.fp) { nonComprese.push(v); continue }
    const e = esiti.get(v.id)
    if (!e) bloccate.push({ ...v, motivi: ['Voce non calcolata'] })
    else if (e.ok) calcolate.push({ ...v, esito: e })
    else bloccate.push({ ...v, motivi: e.motivi })
  }
  return { calcolate, bloccate, nonComprese }
}

/**
 * Perche' la stampa non si puo' fare (vuoto = si puo'). Anche una sola voce FP bloccata ferma la
 * stampa: un certificato a cui manca una finestra del rilievo non deve uscire in silenzio.
 */
export function motiviStampa(p: ParametriRilievoT, esiti: EsitoVoceTrasmittanza[], attiva: boolean): string[] {
  const motivi: string[] = []
  if (!attiva) motivi.push('Verifica contro FP PRO in corso: la stampa si accende quando i calcoli tornano uguali a FP')
  if (!p.zona) motivi.push('Manca la zona climatica: scegliere il comune o la zona')
  if (esiti.length === 0) motivi.push('Nessuna voce FP PRO nel rilievo')
  const bloccate = esiti.filter(e => !e.ok).length
  if (bloccate > 0) motivi.push(`${bloccate === 1 ? '1 voce bloccata' : `${bloccate} voci bloccate`}: risolvere i motivi indicati`)
  return motivi
}
