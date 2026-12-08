// Comandi della barra del disegno, come in FP PRO: prima si sceglie il comando, poi si tocca la
// zona (o il pezzo). Solo struttura: nessun profilo viene scelto qui.
import type { Apertura, Materiale, Verso, Zona } from '@/types/rilievo-grafico'
import type { DisegnoCalcolato } from './geometria'
import { ingombro } from './forma'
import {
  aggiornaAnta, dividi, eliminaElemento, eliminaTaglio, griglia, mettiAnta, mettiTelaio, riempi, togliTelaio, trovaZona, zonaDiElemento,
} from './modifiche'

export type Comando =
  | { tipo: 'seleziona' }
  | { tipo: 'cancella' }
  | { tipo: 'telaio' }
  | { tipo: 'montante' }
  | { tipo: 'traverso' }
  | { tipo: 'griglia'; colonne: number; righe: number; passanti: Verso }
  | { tipo: 'anta'; apertura: Apertura; numero: number; mano: 'sx' | 'dx' | null }
  | { tipo: 'riempi'; materiale: Materiale | null }

export type Bersaglio = { tipo: 'zona' | 'pezzo'; id: string }

/** radice null = niente cambia (avviso spiega perche') */
export interface Esito { radice: Zona | null; avviso?: string }

const NON_QUI = 'Questo comando va su una zona: tocca il centro di un campo'

/** Toglie un taglio di una divisione, con le quote attuali misurate dal lato da cui e' quotata */
function cancellaTaglio(radice: Zona, calc: DisegnoCalcolato, pezzoId: string, divisione: string): Zona | null {
  const zona = zonaDiElemento(radice, divisione)
  const zc = zona && calc.zone.find(x => x.id === zona.id)
  if (!zona || zona.contenuto.tipo !== 'divisione' || !zc) return null
  const div = zona.contenuto
  const indice = Number(pezzoId.split('#')[1])
  const b = ingombro(zc.poligono.p)
  const [inizio, fine] = div.verso === 'montante' ? [b.minX, b.maxX] : [b.minY, b.maxY]
  const quote = calc.quote.filter(q => q.id.startsWith(`${div.id}#`)).sort((a, c) => Number(a.id.split('#')[1]) - Number(c.id.split('#')[1]))
  const attuali = quote.map(q => (q.da === 'inizio' ? q.valore : fine - inizio - q.valore))
  const da = div.posizione.modo === 'quote' ? div.posizione.da : 'inizio'
  return eliminaTaglio(radice, div.id, indice, attuali.map(x => (da === 'inizio' ? x : fine - inizio - x)))
}

/** Applica il comando al bersaglio toccato. Stesso albero restituito = nessun cambiamento. */
export function applicaComando(radice: Zona, calc: DisegnoCalcolato, comando: Comando, bersaglio: Bersaglio): Esito {
  if (comando.tipo === 'seleziona') return { radice: null }
  const pezzo = bersaglio.tipo === 'pezzo' ? calc.pezzi.find(p => p.id === bersaglio.id) ?? null : null
  if (bersaglio.tipo === 'pezzo' && !pezzo) return { radice: null }
  // Il fermavetro e' il bordo della sua zona: vale come toccare la zona
  const zonaId = bersaglio.tipo === 'zona' ? bersaglio.id
    : pezzo && (pezzo.ruolo === 'fermavetro' || pezzo.ruolo === 'fermapannello') ? pezzo.elemento : null
  const esito = (r: Zona): Esito => (r === radice ? { radice: null, avviso: 'Qui non si può: la zona è già divisa o ha già un contenuto' } : { radice: r })

  if (zonaId) {
    if (!trovaZona(radice, zonaId)) return { radice: null }
    switch (comando.tipo) {
      case 'montante':
      case 'traverso': return esito(dividi(radice, zonaId, comando.tipo, { modo: 'uguali' }, 2))
      case 'griglia': return esito(griglia(radice, zonaId, comando.colonne, comando.righe, comando.passanti))
      case 'anta': return esito(mettiAnta(radice, zonaId, comando.apertura, comando.numero, comando.mano))
      case 'telaio': return esito(mettiTelaio(radice, zonaId))
      case 'riempi': return esito(riempi(radice, zonaId, comando.materiale))
      case 'cancella': return esito(riempi(radice, zonaId, null))
    }
  }

  const p = pezzo!
  const esterno = p.ruolo === 'telaio' && p.elemento === 'telaio'
  if (comando.tipo === 'cancella') {
    if (esterno) return { radice: null, avviso: 'Il telaio esterno non si cancella: cambia la forma con Forme' }
    if (p.ruolo === 'montante' || p.ruolo === 'traverso') {
      const r = cancellaTaglio(radice, calc, p.id, p.elemento)
      return r ? esito(r) : { radice: null }
    }
    if (p.ruolo === 'telaio') return esito(togliTelaio(radice, p.elemento))
    return esito(eliminaElemento(radice, p.elemento))
  }
  const anta = p.ruolo === 'anta' || p.ruolo === 'anta_scorrevole' || p.ruolo === 'riporto'
  if (anta && comando.tipo === 'anta') {
    return esito(aggiornaAnta(radice, p.elemento, { apertura: comando.apertura, numero: comando.numero, mano: comando.mano }))
  }
  if (anta && comando.tipo === 'telaio') {
    const z = zonaDiElemento(radice, p.elemento)
    return z ? esito(mettiTelaio(radice, z.id)) : { radice: null }
  }
  return { radice: null, avviso: NON_QUI }
}
