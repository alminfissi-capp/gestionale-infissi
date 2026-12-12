// Calcolo costi/utile di un preventivo — fonte unica della formula del "Report interno".
// Usato sia da DettaglioPreventivo (tabella per-articolo + riepilogo) sia dalle statistiche
// commesse (analisi costi/utili stimati per mese).

import type { ArticoloPreventivoRow } from '@/types/preventivo'
import { senzaProvvigione } from '@/lib/provvigione'

// Sottoinsieme di campi necessari al calcolo costi (così il server può passare righe parziali).
export type ArticoloCosti = Pick<
  ArticoloPreventivoRow,
  | 'tipo'
  | 'quantita'
  | 'costo_acquisto_unitario'
  | 'costo_posa'
  | 'config_su_misura'
  | 'config_scorrevole'
> & {
  /** Righe da un rilievo FP PRO: il calcolo intero (DettaglioPreventivo, stampa) */
  config_fppro?: ArticoloPreventivoRow['config_fppro']
  /** ...oppure solo il suo prezzo, letto con `prezzo_fp:config_fppro->calcolo->prezzo` (letture leggere) */
  prezzo_fp?: unknown
  /** Righe da una vetrina inox: stesso calcolo dei rilievi FP (spec 2026-12-12) */
  config_inox?: ArticoloPreventivoRow['config_inox']
  /** ...oppure solo il suo prezzo, letto con `prezzo_inox:config_inox->calcolo->prezzo` */
  prezzo_inox?: unknown
}

/**
 * Righe nate dal calcolo di un rilievo FP PRO: spese generali, provvigione e spese varie sono
 * costi (stanno nel prezzo come le spese varie del su misura); senza contarle finirebbero
 * nell'utile, che deve restare quello del rilievo (% sul costo industriale).
 */
function speseFp(a: ArticoloCosti): number | null {
  const calcolo = (a.config_fppro?.calcolo ?? a.config_inox?.calcolo) as { prezzo?: unknown } | undefined
  const p = (a.prezzo_fp ?? a.prezzo_inox ?? calcolo?.prezzo) as Record<string, unknown> | null | undefined
  if (!p || typeof p !== 'object') return null
  const n = (k: string) => (typeof p[k] === 'number' && Number.isFinite(p[k]) ? (p[k] as number) : null)
  const [puro, industriale, provvigione, speseVarie] = [n('costoPuro'), n('costoIndustriale'), n('provvigione'), n('speseVarie')]
  if (puro === null || industriale === null || provvigione === null || speseVarie === null) return null
  return Math.round((industriale - puro + provvigione + speseVarie) * 100) / 100
}

// Costo materiali (acq), posa e spese varie per UNITÀ di un articolo.
// Per su_misura/scorrevole usa la config come fonte attendibile (funziona anche
// su articoli già salvati); altrimenti i campi costo della riga.
// Le spese varie (solo su_misura) sono un COSTO aggiuntivo incluso nel prezzo di vendita:
// il form compone prezzo = prodotto + accessori + mano d'opera + spese varie + utile.
// Ometterle qui le farebbe ricadere sull'utile, gonfiandolo.
export function costiArticolo(a: ArticoloCosti): { acq: number; posa: number; spese: number } {
  if (a.tipo === 'su_misura' && a.config_su_misura)
    return {
      acq: a.config_su_misura.totale_prodotto + a.config_su_misura.totale_accessori,
      posa: a.config_su_misura.mano_dopera,
      spese: a.config_su_misura.spese_varie_calcolate || 0,
    }
  if (a.tipo === 'scorrevole' && a.config_scorrevole)
    return {
      acq: a.config_scorrevole.dettaglio.totale_riga,
      posa: a.config_scorrevole.posa ?? a.costo_posa,
      spese: 0,
    }
  return { acq: a.costo_acquisto_unitario, posa: a.costo_posa, spese: (a.tipo === 'libera' ? speseFp(a) : null) ?? 0 }
}

export type CostiPreventivo = {
  materiali: number   // Σ acq × quantità
  posa: number        // Σ posa × quantità
  spese: number       // Σ spese varie × quantità (articoli su misura; righe FP PRO: spese generali + provvigione + spese varie)
  trasporto: number   // spese trasporto come costo, senza la parte di provvigione
  provvigione: number // quota agente dopo lo sconto (0 se nessuna)
  costoTotale: number // materiali + posa + spese + trasporto + provvigione
  utile: number       // totaleArticoli − costoTotale
}

/** Il Report interno ha qualcosa da mostrare: costi, trasporto o provvigione */
export function mostraReportInterno(c: Pick<CostiPreventivo, 'materiali' | 'posa' | 'spese' | 'trasporto' | 'provvigione'>): boolean {
  return c.materiali !== 0 || c.posa !== 0 || c.spese !== 0 || c.trasporto !== 0 || c.provvigione !== 0
}

// Aggrega i costi/utile di un intero preventivo.
// utile = totaleArticoli − (materiali + posa + speseVarie + trasporto + provvigione).
// Con provvigione: speseTrasporto (quello salvato, gia' maggiorato) si conta senza la sua
// parte di provvigione, che e' gia' dentro `provvigione.importo` (non contarla due volte).
export function calcolaCostiPreventivo(
  articoli: ArticoloCosti[],
  totaleArticoli: number,
  speseTrasporto: number,
  provvigione?: { percentuale: number; importo: number },
): CostiPreventivo {
  let materiali = 0
  let posa = 0
  let spese = 0
  for (const a of articoli) {
    const c = costiArticolo(a)
    materiali += c.acq * a.quantita
    posa += c.posa * a.quantita
    spese += c.spese * a.quantita
  }
  const pct = Number(provvigione?.percentuale) || 0
  const trasporto = pct > 0 ? senzaProvvigione(speseTrasporto, pct) : speseTrasporto
  const quotaAgente = Number(provvigione?.importo) || 0
  const costoTotale = materiali + posa + spese + trasporto + quotaAgente
  const utile = totaleArticoli - costoTotale
  return { materiali, posa, spese, trasporto, provvigione: quotaAgente, costoTotale, utile }
}
