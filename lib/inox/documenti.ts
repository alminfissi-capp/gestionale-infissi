// Documenti per l'officina di un progetto inox: distinta di taglio unica (CSV) e dati del progetto
// WinStudio messi nel progetto del motore prima di generare scheda e disegni. Puro.
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'

const BOM = '﻿'

/** Testo libero nell'intestazione: niente ';' o a capo (nuove celle) né '=+-@' iniziali (formule di Excel) */
const testoSicuro = (t: string) => t.replace(/[;\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]+/, '').trim()

/** Il progetto del motore con nome, cliente e ditta del progetto WinStudio (non si chiedono due volte) */
export function progettoPerDocumenti(progetto: unknown, d: { nome: string; posizione: string; cliente: string }): ProgettoInox {
  const p = E.migrate(progetto)
  p.name = d.posizione.trim() ? `${d.nome} – ${d.posizione.trim()}` : d.nome
  p.cliente = d.cliente
  p.ditta = 'A.L.M. Infissi'
  return p
}

/** Un CSV per tutto il progetto: per ogni vetrina un'intestazione e le righe di csv.cutList del motore */
export function distintaProgetto(vetrine: { posizione: string; quantita: number; progetto: unknown }[]): string {
  const parti = vetrine.map((v, i) => {
    const intestazione = [`Vetrina ${i + 1}`, testoSicuro(v.posizione) || null, `q.tà ${v.quantita}`].filter(Boolean).join(' – ')
    const csv = E.csv.cutList(E.migrate(v.progetto))
    return `${intestazione}\n${csv.startsWith(BOM) ? csv.slice(1) : csv}`
  })
  return BOM + parti.join('\n\n')
}

export function nomeFileDistinta(cliente: string): string {
  const pulito = cliente.replace(/[^\p{L}\p{N} _.-]/gu, '').trim()
  return pulito ? `${pulito}_distinta_inox.csv` : 'distinta_inox.csv'
}

/** Scheda d'officina del motore; per il ferro la descrizione non dice «acciaio inox AISI 304» (il motore lo scrive fisso) */
export function schedaOfficina(p: ProgettoInox, materiale: 'inox' | 'ferro'): string {
  const html = E.html.sheetBody(p)
  return materiale === 'ferro' ? html.replace('Serramento in tubolare acciaio inox AISI 304', 'Serramento in tubolare di ferro') : html
}
