'use client'

// Materiale e finitura generale dei tubi (Fase 1). Una vetrina e' tutta inox o tutta ferro; dentro il materiale
// la finitura generale vale per tutti i tubi, poi in Progettazione si cambia tubo per tubo. La finitura non e'
// salvata: si ricava dai tubi. Spec 2026-12-13 materiali e finiture.
import { applicaFinitura, finituraGenerale, tubiConFinitura, tuttiCon } from '@/lib/inox/finitura'
import { etichettaTubo, finitureDi, nomeFinitura, nomeMateriale, type Finitura, type Materiale } from '@/lib/inox/finiture'
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import type { Vetrina } from './useVetrina'

/** Tubi che con la finitura f non sarebbero in archivio (restano, ma vanno sistemati) */
const fuoriArchivio = (p: ProgettoInox, f: Finitura, elenco: Set<string>) =>
  [...new Set(Object.values(p.nodes).flatMap(n => n.items.map(i => i.k)).filter(k => !elenco.has(`${k}|${f}`)))].map(k => etichettaTubo(k, f))

export default function FinituraGenerale({ v, elenco }: { v: Vetrina; elenco: Set<string> }) {
  const attuale = finituraGenerale(v.p)
  const finiture = finitureDi(v.materiale)

  const avvisaFuori = (f: Finitura) => {
    const fuori = fuoriArchivio(v.p, f, elenco)
    return fuori.length === 0 || confirm(`Non sono nell'archivio: ${fuori.join(', ')}. Restano nella vetrina segnati, da cambiare in Progettazione. Continuo?`)
  }
  const scegli = (f: Finitura) => {
    if (tuttiCon(v.p, f)) return
    if (attuale === 'miste') {
      const altri = E.util.clone(v.p)
      const n = Object.values(altri.nodes).flatMap(x => x.items).filter(i => i.fin !== f).length
      if (!confirm(`${n} ${n === 1 ? 'tubo ha' : 'tubi hanno'} un'altra finitura: li rendo tutti ${nomeFinitura(f)}?`)) return
    }
    if (!avvisaFuori(f)) return
    v.modifica(q => applicaFinitura(q, f))
  }
  const cambiaMateriale = (m: Materiale) => {
    if (m === v.materiale) return
    const arrivo = finitureDi(m)[0]
    if (!confirm(`Passo la vetrina a ${nomeMateriale(m)}: ogni tubo resta della sua misura e diventa ${nomeFinitura(arrivo)}. Annulla non torna indietro. Continuo?`)) return
    if (!avvisaFuori(arrivo)) return
    v.cambiaMateriale(m, arrivo)
  }

  return (
    <div className="space-y-3 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">Materiale e finitura dei tubi</h2>
      <div className="grid grid-cols-2 gap-2">
        {(['inox', 'ferro'] as const).map(m => (
          <button key={m} type="button" onClick={() => cambiaMateriale(m)}
            className={`h-11 rounded-lg border text-base font-medium ${v.materiale === m ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
            {m === 'inox' ? 'Acciaio inox' : 'Ferro'}
          </button>
        ))}
      </div>
      <div className={`grid gap-2 ${finiture.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {finiture.map(f => (
          <button key={f} type="button" onClick={() => scegli(f)}
            className={`h-11 rounded-lg border text-base font-medium ${attuale === f ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
            {nomeFinitura(f)}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {attuale === 'miste'
          ? `Miste: ${finiture.filter(f => tubiConFinitura(v.p, f) > 0).map(f => `${tubiConFinitura(v.p, f)} ${nomeFinitura(f)}`).join(', ')}.`
          : 'Vale per tutti i tubi: in Progettazione puoi cambiare la finitura di un singolo tubo.'}
      </p>
    </div>
  )
}
