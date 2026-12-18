/**
 * Trasmittanza termica del serramento come FP PRO (C:\FP_PRO\Termotrasmittanza.ita),
 * UNI EN ISO 10077-1: Uw = (Ag·Ug + Ap·Up + Af·Uf + Lg·Psi_g + Lp·Psi_p) / (Ag + Ap + Af).
 * Logica pura: nessun accesso al database.
 */

export interface Grandezze {
  ag: number; ap: number; af: number; lg: number; lp: number
  ug: number; up: number; uf: number; psiG: number; psiP: number
}

/** Arrotondamento a n decimali senza l'errore dei binari (1.005 → 1.01). */
export function arrotonda(v: number, decimali: number): number {
  const k = 10 ** decimali
  return Math.round((v + Number.EPSILON * Math.sign(v)) * k) / k
}

export function calcolaUw(g: Grandezze): { numeratore: number; denominatore: number; uw: number } {
  const numeratore = g.ag * g.ug + g.ap * g.up + g.af * g.uf + g.lg * g.psiG + g.lp * g.psiP
  const denominatore = g.ag + g.ap + g.af
  if (denominatore <= 0) throw new Error('Superficie del serramento nulla')
  return { numeratore, denominatore, uw: arrotonda(numeratore / denominatore, 2) }
}

export interface RigaPsi { materiale: number; basso_emissivo: boolean; canalina_calda: boolean; psi: number }

/** Psi dalla tabella FP (trasmlinearevetri); null se manca la riga: la voce si blocca, mai Psi 0. */
export function psiVetro(righe: RigaPsi[], materiale: number, bassoEmissivo: boolean, canalinaCalda: boolean): number | null {
  const r = righe.find(x => x.materiale === materiale && x.basso_emissivo === bassoEmissivo && x.canalina_calda === canalinaCalda)
  return r && r.psi > 0 ? r.psi : null
}

export interface ParametriVetro { ug: number; bassoEmissivo: boolean; canalinaCalda: boolean }

/** Ug possibili di una vetrocamera o di un vetro (W/m²K): fuori, quasi sempre la virgola dimenticata. */
export const UG_MIN = 0.3
export const UG_MAX = 6

export const ugValido = (n: number) => Number.isFinite(n) && n >= UG_MIN && n <= UG_MAX

/** Ug scritto a mano: accetta la virgola; null se vuoto, non numerico o fuori da 0,3-6. */
export function leggiUg(testo: string): number | null {
  const s = testo.trim().replace(',', '.')
  if (s === '' || !/^\d*\.?\d+$/.test(s)) return null
  const n = Number(s)
  return ugValido(n) ? n : null
}

/** Parametri della voce: vince la voce campo per campo sul rilievo. Senza Ug: null. */
export function parametriVoce(
  rilievo: Partial<ParametriVetro> | null,
  voce: Partial<ParametriVetro> | null,
): ParametriVetro | null {
  const ug = voce?.ug ?? rilievo?.ug
  if (ug === undefined || ug === null || !ugValido(ug)) return null
  return {
    ug,
    bassoEmissivo: voce?.bassoEmissivo ?? rilievo?.bassoEmissivo ?? false,
    canalinaCalda: voce?.canalinaCalda ?? rilievo?.canalinaCalda ?? false,
  }
}
