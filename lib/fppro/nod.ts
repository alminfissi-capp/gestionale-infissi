/**
 * Record "profilo + riempimento" dei file NOD di FP PRO (GLASSES.NOD, PANELS.NOD).
 *
 * Il NOD e' binario: "FILE_VERSION=0005", poi record da 343 byte (a volte seguiti da blocchi di 400
 * byte con le guarnizioni). Ogni record ha due nomi DXF da 43 byte ciascuno (profilo, poi riempimento)
 * e numeri in virgola mobile a 80 bit (long double). Il numero a 217 byte dall'inizio del primo nome
 * e' la distanza fra il bordo del vetro e la luce del profilo che lo tiene: negativo = il vetro entra
 * nel profilo (-15 fermavetro PL1418, -12 anta SLIDE80), positivo = il vetro sta dentro la luce
 * (+8,5 anta PLANET CVI). Verificato su 13 voci calcolate in FP PRO (105-2024): luce = vetro + 2 x valore.
 * I record si trovano dai nomi, non dal passo fisso, per via dei blocchi aggiunti.
 *
 * I NOD delle serie (AL_62UP.NOD, ED_ES40.NOD...) hanno anche coppie profilo + profilo: allo stesso
 * campo 217 c'e' la distanza dal bordo in vista del primo profilo al bordo del secondo, cioe'
 * l'accostamento dell'anta al telaio o alla divisione (UP61802 + UP61877 = 11,812, nelle commesse 11,81).
 * Verificato sui jobrecord di FP PRO il 2026-12-18 (calcolo/coppie.ts).
 *
 * Lo usa il ponte sul PC (Node senza build): niente import.
 */

export interface CoppiaNod { profilo: string; riempimento: string; valore: number }

const LUNGHEZZA_NOME = 43
const CAMPO_LUCE = 217
const RIEMPIMENTO = /^(GLASSES|PANELS)\\/

/** Numero a 80 bit (x87 extended, little endian). */
function long80(b: Uint8Array, o: number): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const lo = v.getUint32(o, true)
  const hi = v.getUint32(o + 4, true)
  const se = v.getUint16(o + 8, true)
  const e = se & 0x7fff
  if (e === 0 && hi === 0 && lo === 0) return 0
  const segno = se & 0x8000 ? -1 : 1
  return segno * ((hi * 2 ** 32 + lo) / 2 ** 63) * 2 ** (e - 16383)
}

const nomeValido = /^[A-Za-z0-9_\-.]+\\[^\\]{1,40}\.DXF$/i

/** Nome DXF scritto a partire da o (fino allo zero, al massimo 43 byte), o null. */
function nomeA(b: Uint8Array, o: number): string | null {
  if (o + LUNGHEZZA_NOME > b.length) return null
  let s = ''
  for (let i = o; i < o + LUNGHEZZA_NOME; i++) {
    const c = b[i]
    if (c === 0) break
    if (c < 0x20 || c > 0x7e) return null
    s += String.fromCharCode(c)
  }
  return nomeValido.test(s) ? s.toUpperCase() : null
}

/** Tutte le coppie profilo + vetro/pannello del file, nell'ordine in cui stanno. */
export function coppieNod(b: Uint8Array): CoppiaNod[] {
  return coppie(b, (profilo, secondo) => RIEMPIMENTO.test(secondo) && !RIEMPIMENTO.test(profilo))
}

/**
 * Coppie profilo + profilo (i NOD delle serie): il secondo profilo sta nel campo riempimento.
 * Valori fuori misura (record senza il campo) si scartano.
 */
export function coppieProfiliNod(b: Uint8Array): CoppiaNod[] {
  return coppie(b, (profilo, secondo) => !RIEMPIMENTO.test(secondo) && !RIEMPIMENTO.test(profilo))
    .filter(c => Math.abs(c.valore) < 1000)
}

function coppie(b: Uint8Array, tieni: (profilo: string, secondo: string) => boolean): CoppiaNod[] {
  const out: CoppiaNod[] = []
  for (let p = 0; p + CAMPO_LUCE + 10 <= b.length; p++) {
    // Un nome comincia dopo uno zero (o un byte non stampabile) e finisce con ".DXF" + zero.
    if (p > 0 && b[p - 1] >= 0x20 && b[p - 1] <= 0x7e) continue
    const profilo = nomeA(b, p)
    if (!profilo) continue
    const riempimento = nomeA(b, p + LUNGHEZZA_NOME)
    if (!riempimento) continue
    if (tieni(profilo, riempimento)) {
      const valore = Math.round(long80(b, p + CAMPO_LUCE) * 1e4) / 1e4
      if (Number.isFinite(valore)) out.push({ profilo, riempimento, valore })
    }
    p += LUNGHEZZA_NOME * 2 - 1
  }
  return out
}

/**
 * Valore di una coppia: uno solo (i doppioni uguali al centesimo contano una volta), ambiguo se i
 * doppioni sono diversi (FP PRO ne ha di diversi e non sappiamo quale usa: la voce si blocca), null se manca.
 */
export function valoreNod(
  righe: CoppiaNod[], profilo: string, riempimento: string,
): { valore: number } | { ambiguo: number[] } | null {
  const p = profilo.toUpperCase()
  const r = riempimento.toUpperCase()
  const valori = [...new Set(righe.filter(x => x.profilo.toUpperCase() === p && x.riempimento.toUpperCase() === r)
    .map(x => Math.round(x.valore * 100) / 100))].sort((a, b) => a - b)
  if (valori.length === 0) return null
  return valori.length === 1 ? { valore: valori[0] } : { ambiguo: valori }
}
