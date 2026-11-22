// lib/cronometro.ts
//
// La regola con cui il cronometro delle attivita' conta il tempo: solo dentro
// le finestre di lavoro del giorno (apertura-pausa, pausa-chiusura), in ora
// italiana, saltando i giorni chiusi. E' la copia lato browser di
// `secondi_lavorativi` in Postgres: il database scrive i secondi veri, questa
// serve solo al numero che sale a schermo. Le due devono dare lo stesso conto.
import { aggiungiGiorni, statoGiorno } from '@/lib/calendario'
import type { Chiusura, OrariLavoro } from '@/types/calendario'

const FUSO = 'Europe/Rome'

const formatoRoma = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
})

function partiRoma(ms: number): Record<string, number> {
  const parti: Record<string, number> = {}
  for (const p of formatoRoma.formatToParts(new Date(ms))) {
    if (p.type !== 'literal') parti[p.type] = Number(p.value)
  }
  return parti
}

/** Scarto in ms fra l'ora italiana e UTC in quell'istante (+1h o +2h). */
function scartoRoma(ms: number): number {
  const p = partiRoma(ms)
  const comeUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return comeUtc - Math.floor(ms / 1000) * 1000
}

/** Istante (ms) dell'ora locale italiana `ora` ('HH:MM') del giorno `data`. */
export function istanteRoma(data: string, ora: string): number {
  const [a, m, g] = data.split('-').map(Number)
  const [h, mi] = ora.split(':').map(Number)
  const comeUtc = Date.UTC(a, m - 1, g, h, mi)
  // Due passi: lo scarto dipende dall'istante, che dipende dallo scarto.
  const primo = comeUtc - scartoRoma(comeUtc)
  return comeUtc - scartoRoma(primo)
}

/** Il giorno 'YYYY-MM-DD' in Italia nell'istante `ms`. */
export function dataRoma(ms: number): string {
  const p = partiRoma(ms)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export type Finestra = { inizio: number; fine: number }

/** Le fasce di lavoro di un giorno: nessuna se e' chiuso, due con la pausa. */
export function finestreGiorno(
  data: string,
  orari: OrariLavoro,
  chiusure: Chiusura[]
): Finestra[] {
  const stato = statoGiorno(data, orari, chiusure)
  if (!stato.aperto) return []
  const orario = orari[(new Date(`${data}T00:00:00Z`).getUTCDay() + 6) % 7]
  const inizio = istanteRoma(data, stato.apertura)
  const fine = istanteRoma(data, stato.chiusura)
  if (orario.pausa_inizio && orario.pausa_fine) {
    return [
      { inizio, fine: istanteRoma(data, orario.pausa_inizio) },
      { inizio: istanteRoma(data, orario.pausa_fine), fine },
    ]
  }
  return [{ inizio, fine }]
}

/** Secondi interi di [daMs, aMs] che cadono dentro le finestre di lavoro. */
export function secondiLavorativi(
  daMs: number,
  aMs: number,
  orari: OrariLavoro,
  chiusure: Chiusura[]
): number {
  if (aMs <= daMs) return 0
  let totale = 0
  const ultimo = dataRoma(aMs)
  for (let data = dataRoma(daMs); data <= ultimo; data = aggiungiGiorni(data, 1)) {
    for (const f of finestreGiorno(data, orari, chiusure)) {
      totale += Math.max(0, Math.min(aMs, f.fine) - Math.max(daMs, f.inizio))
    }
  }
  return Math.floor(totale / 1000)
}

/**
 * Fine della giornata di lavoro in cui cade `ms`: la chiusura di quel giorno.
 * Se il giorno e' chiuso, o `ms` e' gia' oltre la chiusura, e' `ms` stesso:
 * una sessione partita fuori orario vale zero.
 */
export function fineGiornata(ms: number, orari: OrariLavoro, chiusure: Chiusura[]): number {
  const finestre = finestreGiorno(dataRoma(ms), orari, chiusure)
  if (finestre.length === 0) return ms
  return Math.max(ms, finestre[finestre.length - 1].fine)
}
