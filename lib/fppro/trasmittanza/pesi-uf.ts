/**
 * Pesi dell'Uf medio come FP PRO: l'area dei profili Af (L x H meno le luci dei vetri) divisa fra le
 * sezioni. Regola ricavata dai calcoli salvati in FP PRO (105-2024) e verificata al decimo di milionesimo
 * sull'Uf medio di due voci (fisso + anta con montante, porta con sopraluce e traverso):
 * - un montante o un traverso fra due vetri prende la striscia piena fra le due luci, per tutta la
 *   larghezza o altezza del serramento (o fino a un'altra striscia gia' messa);
 * - ogni vetro ha poi la sua cella (fino al bordo esterno o alle strisce): la cella meno la luce si
 *   divide in quattro trapezi con le diagonali dagli angoli della luce agli angoli della cella, e ogni
 *   trapezio va alla sezione di quel lato.
 * Su una voce con due ante e vasistas sopra (105-2024 voce 13) la regola da' 1,62988 contro 1,627287
 * di FP PRO: quando una striscia finisce contro un'altra (riporto contro traverso) FP fa altro, non
 * ancora capito. Quel caso si blocca finche' non e' verificato.
 */
import type { Lato } from '../calcolo/geometria'

export interface Rett { x0: number; y0: number; x1: number; y1: number }
export interface BordoLati { lati: { campo: number; lato: Lato }[]; lunghezza: number }

interface Striscia { verticale: boolean; g0: number; g1: number; a: number; b: number; da: number; fino: number; bordi: number[] }

const EPS = 0.01
const area = (r: Rett) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0)
/** Area di un poligono (formula di Gauss). */
function poligono(p: [number, number][]): number {
  let s = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]
    const [x2, y2] = p[(i + 1) % p.length]
    s += x1 * y2 - x2 * y1
  }
  return Math.abs(s) / 2
}

/** Area in mm² di ogni bordo (stesso ordine), o il motivo per cui la voce non si puo' pesare come FP PRO. */
export function areePerBordo(L: number, H: number, luci: Rett[], bordi: BordoLati[]): number[] | { bloccato: string } {
  const fuori = { bloccato: 'Disposizione dei vetri non ancora gestita per l\'Uf medio come FP PRO' }
  const aree = bordi.map(() => 0)

  // Strisce delle divisioni: le sezioni che uniscono due vetri affacciati.
  const strisce: Striscia[] = []
  for (let i = 0; i < bordi.length; i++) {
    const b = bordi[i]
    if (b.lati.length !== 2) continue
    const [p, q] = b.lati
    const verticale = p.lato === 'destra' || p.lato === 'sinistra'
    const prima = p.lato === 'destra' || p.lato === 'alto' ? luci[p.campo] : luci[q.campo]
    const dopo = prima === luci[p.campo] ? luci[q.campo] : luci[p.campo]
    if (!prima || !dopo) return fuori
    const g0 = verticale ? prima.x1 : prima.y1
    const g1 = verticale ? dopo.x0 : dopo.y0
    const a = verticale ? Math.max(prima.y0, dopo.y0) : Math.max(prima.x0, dopo.x0)
    const bb = verticale ? Math.min(prima.y1, dopo.y1) : Math.min(prima.x1, dopo.x1)
    if (!(g1 > g0) || !(bb > a)) return fuori
    const s = strisce.find(x => x.verticale === verticale && Math.abs(x.g0 - g0) < EPS && Math.abs(x.g1 - g1) < EPS)
    if (s) { s.a = Math.min(s.a, a); s.b = Math.max(s.b, bb); s.bordi.push(i) } else strisce.push({ verticale, g0, g1, a, b: bb, da: 0, fino: 0, bordi: [i] })
  }
  // Le strisce piu' lunghe prima: ognuna corre fino al bordo esterno o a una striscia gia' messa.
  strisce.sort((x, y) => (y.b - y.a) - (x.b - x.a))
  const messe: Striscia[] = []
  for (const s of strisce) {
    const fine = s.verticale ? H : L
    let da = 0, fino = fine
    for (const t of messe) {
      if (t.verticale === s.verticale) continue
      if (!(t.da < s.g1 - EPS && t.fino > s.g0 + EPS)) continue
      if (t.g1 <= s.a + EPS) da = Math.max(da, t.g1)
      if (t.g0 >= s.b - EPS) fino = Math.min(fino, t.g0)
    }
    // Striscia che finisce contro un'altra: regola di FP non ancora verificata (voce 13 di prova).
    if (da > 0 || fino < fine) return { bloccato: 'Montante o riporto che finisce contro un traverso (o il contrario): Uf medio non ancora verificato su FP PRO' }
    s.da = da
    s.fino = fino
    messe.push(s)
  }
  const rettStriscia = (s: Striscia): Rett => (s.verticale ? { x0: s.g0, x1: s.g1, y0: s.da, y1: s.fino } : { x0: s.da, x1: s.fino, y0: s.g0, y1: s.g1 })

  // Celle dei vetri: dalla luce fino al bordo esterno o alla prima striscia.
  const celle = luci.map(l => {
    const c = { x0: 0, y0: 0, x1: L, y1: H }
    for (const s of messe) {
      const r = rettStriscia(s)
      if (s.verticale && r.y0 < l.y1 - EPS && r.y1 > l.y0 + EPS) {
        if (r.x1 <= l.x0 + EPS) c.x0 = Math.max(c.x0, r.x1)
        if (r.x0 >= l.x1 - EPS) c.x1 = Math.min(c.x1, r.x0)
      }
      if (!s.verticale && r.x0 < l.x1 - EPS && r.x1 > l.x0 + EPS) {
        if (r.y1 <= l.y0 + EPS) c.y0 = Math.max(c.y0, r.y1)
        if (r.y0 >= l.y1 - EPS) c.y1 = Math.min(c.y1, r.y0)
      }
    }
    return c
  })
  // Controllo: strisce e celle devono coprire il serramento senza buchi ne' sovrapposizioni.
  const coperto = messe.reduce((t, s) => t + area(rettStriscia(s)), 0) + celle.reduce((t, c) => t + area(c), 0)
  if (Math.abs(coperto - L * H) > 1) return fuori
  for (let k = 0; k < luci.length; k++) {
    const l = luci[k], c = celle[k]
    if (l.x0 < c.x0 - EPS || l.x1 > c.x1 + EPS || l.y0 < c.y0 - EPS || l.y1 > c.y1 + EPS) return fuori
  }

  for (const s of messe) {
    const tot = s.bordi.reduce((t, i) => t + bordi[i].lunghezza, 0)
    for (const i of s.bordi) aree[i] += area(rettStriscia(s)) * bordi[i].lunghezza / tot
  }
  for (let k = 0; k < luci.length; k++) {
    const l = luci[k], c = celle[k]
    const trapezi: Record<Lato, number> = {
      basso: poligono([[c.x0, c.y0], [c.x1, c.y0], [l.x1, l.y0], [l.x0, l.y0]]),
      alto: poligono([[c.x0, c.y1], [c.x1, c.y1], [l.x1, l.y1], [l.x0, l.y1]]),
      sinistra: poligono([[c.x0, c.y0], [c.x0, c.y1], [l.x0, l.y1], [l.x0, l.y0]]),
      destra: poligono([[c.x1, c.y0], [c.x1, c.y1], [l.x1, l.y1], [l.x1, l.y0]]),
    }
    for (const lato of ['basso', 'alto', 'sinistra', 'destra'] as const) {
      if (trapezi[lato] < 1) continue
      const suoi = bordi.map((b, i) => ({ b, i })).filter(x => x.b.lati.length === 1 && x.b.lati[0].campo === k && x.b.lati[0].lato === lato)
      if (suoi.length === 0) return { bloccato: `Lato ${lato} di un vetro senza sezione di profili: Uf medio non calcolabile` }
      const tot = suoi.reduce((t, x) => t + x.b.lunghezza, 0)
      for (const x of suoi) aree[x.i] += trapezi[lato] * x.b.lunghezza / tot
    }
  }
  return aree
}
