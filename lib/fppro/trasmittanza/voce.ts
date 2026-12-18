/**
 * Trasmittanza di una voce e riepilogo del rilievo: aree (aree.ts) + Uf degli incroci (incroci.ts)
 * + Ug scritto a mano + Psi dalla tabella FP. Raccoglie tutti i motivi di blocco, non solo il primo.
 */
import type { EsitoAree } from './aree'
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

  const usati = new Map<string, IncrocioUsato>()
  if (!('bloccato' in a.aree)) {
    if (a.aree.pannelli > 0) motivi.push('Voce con pannelli: pannelli non ancora gestiti nei certificati (in FP PRO manca l\'Up)')
    avvisi.push(...a.aree.avvisi)
    if (a.aree.bordi.length === 0) motivi.push('Nessuna sezione di profili trovata nella voce')
    for (const b of a.aree.bordi) {
      const mancaSerie = b.codici.filter(c => !a.serieDi(c))
      if (mancaSerie.length > 0) { motivi.push(`Serie non trovata per ${mancaSerie.join(', ')}`); continue }
      const e = cercaUf(a.incroci, { profili: b.codici.map(c => ({ serie: a.serieDi(c)!, codice: c })), binario: b.binario })
      if ('bloccato' in e) { motivi.push(e.bloccato); continue }
      if (e.avviso) avvisi.push(e.avviso)
      const chiave = `${b.codici.join('+')}#${b.binario}`
      const area = (b.lunghezza * b.larghezza) / 1e6
      const prima = usati.get(chiave)
      if (prima) prima.area += area
      else usati.set(chiave, { codici: b.codici, binario: b.binario, uf: e.uf, origine: e.origine, area })
    }
  }

  const unici = [...new Set(motivi)]
  if (unici.length > 0 || 'bloccato' in a.aree || !a.parametri || psiG === null) return { ok: false, motivi: unici }

  const incroci = [...usati.values()]
  for (const i of incroci.filter(i => i.origine === 'serie')) {
    avvisi.push(`Uf di serie (nessun incrocio in FP PRO) per ${i.codici.join(' + ')}`)
  }
  // Uf medio pesato sulle aree delle sezioni: DEDOTTO, da confermare sul banco di prova.
  const areaTot = incroci.reduce((s, i) => s + i.area, 0)
  if (!(areaTot > 0)) return { ok: false, motivi: ['Sezioni dei profili senza larghezza'] }
  const uf = incroci.reduce((s, i) => s + i.uf * i.area, 0) / areaTot
  const grandezze: Grandezze = {
    ag: a.aree.ag, ap: a.aree.ap, af: a.aree.af, lg: a.aree.lg, lp: a.aree.lp,
    ug: a.parametri.ug, up: 0, uf, psiG, psiP: 0,
  }
  return { ok: true, grandezze, ...calcolaUw(grandezze), incroci, avvisi: [...new Set(avvisi)] }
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
