/**
 * Fotografia dei certificati: i valori usati alla stampa, salvati in rilievo_certificati_trasmittanza.
 * La ristampa legge solo questa (mai ricalcola): resta identica anche se FP PRO cambia un Uf.
 */
import { nomeCliente } from '@/lib/clienti-identita'
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'
import type { ParametriVetro } from './formula'
import { FONTE_LIMITI, LIMITI_UW, type Zona } from './limiti'
import type { EsitoVoceTrasmittanza } from './voce'

type EsitoOk = Extract<EsitoVoceTrasmittanza, { ok: true }>

export interface VoceDaFotografare {
  numero: number; descrizione: string; serie: string; L: number; H: number; quantita: number
  esito: EsitoOk; parametri: ParametriVetro
}

export interface FotografiaCertificati {
  versione: 1
  creato: string
  /** "Nome Cognome" (o ragione sociale) */
  cliente: string
  cantiere: string
  comune: string
  zona: Zona
  limite: number
  fonteLimiti: string
  azienda: { ragioneSociale: string; indirizzo: string; piva: string; logo: string | null }
  voci: VoceDaFotografare[]
  /** sincronizzato_at piu' recente dei dati termici di FP PRO usati */
  sincronizzazione: string
}

export function creaFotografia(a: {
  creato: string
  cliente: ClienteSnapshotRilievo
  comune: string
  zona: Zona
  azienda: FotografiaCertificati['azienda']
  voci: VoceDaFotografare[]
  sincronizzazione: string
}): FotografiaCertificati {
  const cantiere = a.cliente.cantiere
    || [a.cliente.via, a.cliente.civico, a.cliente.citta].filter(Boolean).join(' ')
    || a.cliente.indirizzo || ''
  return {
    versione: 1, creato: a.creato, cliente: nomeCliente(a.cliente), cantiere, comune: a.comune,
    zona: a.zona, limite: LIMITI_UW[a.zona], fonteLimiti: FONTE_LIMITI,
    azienda: a.azienda, voci: a.voci, sincronizzazione: a.sincronizzazione,
  }
}

const due = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Voci il cui Uw ricalcolato oggi e' diverso da quello stampato (per numero di voce). */
export function differenzeDaOggi(f: FotografiaCertificati, oggi: Map<number, EsitoVoceTrasmittanza>): string[] {
  const out: string[] = []
  for (const v of f.voci) {
    const e = oggi.get(v.numero)
    if (!e || !e.ok) out.push(`Voce ${v.numero}: oggi non calcolabile`)
    else if (e.uw !== v.esito.uw) out.push(`Voce ${v.numero}: oggi ${due(e.uw)} invece di ${due(v.esito.uw)}`)
  }
  return out
}
