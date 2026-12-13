// Il progetto che arriva dal browser, ripulito prima di salvarlo: i disegni del motore scrivono
// alcuni valori (codice del tubo, numeri) senza esc(), quindi solo tubi a catalogo, finiture note
// e numeri veri. Il motore resta intatto. Puro.
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import { eFinitura, finitureDi, materialeDi, type Materiale } from '@/lib/inox/finiture'

const numero = (v: unknown, base: number) => (typeof v === 'number' && Number.isFinite(v) ? v : base)
const numeroONull = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) ? v : null)

/** materiale: una vetrina non mescola mai inox e ferro; una finitura sconosciuta o dell'altro materiale diventa la prima del materiale */
export function normalizzaProgetto(src: unknown, materiale: Materiale = 'inox'): ProgettoInox {
  const p = E.migrate(src)
  const d = E.defaultProject()
  for (const k of ['L', 'H', 'gPav', 'gCen'] as const) p.frame[k] = numero(p.frame[k], d.frame[k])
  for (const c of p.frame.cols) {
    c.w = numeroONull(c.w)
    for (const r of c.rows) r.h = numeroONull(r.h)
  }
  for (const nodo of Object.values(p.nodes)) {
    nodo.items = nodo.items.filter(i => typeof i.k === 'string' && i.k in E.CAT)
    for (const i of nodo.items) {
      i.x = numero(i.x, 0)
      i.y = numero(i.y, 0)
      if (!eFinitura(i.fin) || materialeDi(i.fin) !== materiale) i.fin = finitureDi(materiale)[0]
    }
    if ('glass' in nodo && nodo.glass) { nodo.glass.x = numero(nodo.glass.x, 0); nodo.glass.y = numero(nodo.glass.y, 0) }
  }
  return p
}
