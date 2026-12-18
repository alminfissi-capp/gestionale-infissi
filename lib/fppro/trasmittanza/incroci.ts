/**
 * Uf di un incrocio di profili come FP PRO (C:\FP_PRO\Sql\TermoTrasm.xml):
 * - GET_TTPROFILI: stessa sequenza (serie, codice) nell'ordine dato o inverso, stesse coppie vuote
 *   in coda, stesso BinarioScorrevole;
 * - GET_TTPROFILI_DEFAULT: riga della serie con tutti i codici vuoti (senza filtro sul binario).
 * Le query non hanno ORDER BY: MySQL (InnoDB) restituisce le righe in ordine di chiave, quindi con
 * righe doppie vale quella col pkid piu' basso (dedotto, da confermare sul banco di prova).
 * Il confronto e' senza maiuscole/minuscole come la collation di MySQL.
 */

import { arrotonda } from './formula'

export interface RigaIncrocio {
  fp_id: number
  uf: number | null
  profili: { serie: string | null; codice: string | null }[]
  binario: number
}

export interface Sezione { profili: { serie: string; codice: string }[]; binario: number }

export type EsitoUf =
  | { uf: number; origine: 'incrocio' | 'serie'; fpId: number; avviso?: string }
  | { bloccato: string }

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()
const chiave = (ps: { serie: string | null; codice: string | null }[]) =>
  ps.map(p => `${norm(p.serie)}|${norm(p.codice)}`).join('#')

/** Uf con virgola per i messaggi. */
const v = (n: number) => arrotonda(n, 2).toLocaleString('it-IT', { minimumFractionDigits: 2 })

export const SEGNAPOSTO_UF = 7

export function cercaUf(righe: RigaIncrocio[], s: Sezione): EsitoUf {
  const codici = s.profili.map(p => p.codice).join(' + ')
  const diretta = chiave(s.profili)
  const inversa = chiave([...s.profili].reverse())
  const ordinate = [...righe].sort((a, b) => a.fp_id - b.fp_id)

  let trovate = ordinate.filter(r => r.binario === s.binario && (chiave(r.profili) === diretta || chiave(r.profili) === inversa))
  let origine: 'incrocio' | 'serie' = 'incrocio'
  if (trovate.length === 0) {
    const serie = norm(s.profili[0]?.serie)
    trovate = ordinate.filter(r => r.profili.length >= 1 && norm(r.profili[0].serie) === serie &&
      r.profili.every((p, i) => norm(p.codice) === '' && (i === 0 || norm(p.serie) === '')))
    origine = 'serie'
  }
  if (trovate.length === 0) return { bloccato: `Manca Uf in FP PRO per ${codici}` }

  const prima = trovate[0]
  if (prima.uf === null || prima.uf <= 0 || prima.uf === SEGNAPOSTO_UF) {
    const dove = origine === 'serie' ? `serie ${s.profili[0]?.serie}` : codici
    return { bloccato: `Uf segnaposto di FP per ${dove} (${prima.uf ?? 'vuoto'}): scrivere il valore vero in FP PRO` }
  }
  const diversi = [...new Set(trovate.map(r => r.uf).filter((u): u is number => u !== null && u !== prima.uf))]
  const esito: EsitoUf = { uf: prima.uf, origine, fpId: prima.fp_id }
  if (diversi.length > 0) {
    esito.avviso = `In FP PRO ci sono piu' righe per ${codici} con Uf diversi (${[prima.uf, ...diversi].map(v).join(' / ')}): ` +
      `usato ${v(prima.uf)} come FP`
  }
  return esito
}
