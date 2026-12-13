'use client'

// Vetro delle ante e dei fissi (Fase 1): tipi, €/m² e spessori dall'archivio (copia nel progetto), spessore a mano se non si sa.
// Cambiare tipo ricentra il vetro nei nodi, come il programma originale.
import { InoxEngine as E } from '@/lib/inox/motore'
import { spessoreVetro, tipiVetro } from '@/lib/inox/listino'
import type { ListinoInox } from '@/types/inox'
import CampoNumero from './CampoNumero'
import type { Vetrina } from './useVetrina'

const { f0, eur } = E.util

export default function SceltaVetri({ v, listino }: { v: Vetrina; listino: ListinoInox }) {
  const { p, calc, modifica } = v
  const tipi = tipiVetro(listino, [p.glass.A.type, p.glass.F.type])
  const sceltaVetro = (kind: 'A' | 'F', nome: string) => {
    modifica(q => {
      const G = q.glass[kind]
      G.type = nome
      const t = spessoreVetro(listino, nome)
      if (t !== null) G.t = t
      const prezzo = listino.vetri[nome]
      if (typeof prezzo === 'number' && Number.isFinite(prezzo)) G.p = prezzo
      for (const id of kind === 'A' ? (['TA'] as const) : (['TF', 'MF'] as const)) E.centerGlass(q, id)
    })
  }

  return (
    <div className="space-y-4">
      {(['A', 'F'] as const).map(kind => {
        const G = p.glass[kind]
        const lista = calc.glass.list.filter(g => g.kind === kind)
        return (
          <div key={kind} className="space-y-3 rounded-xl border bg-white p-4">
            <h2 className="font-semibold">{kind === 'A' ? 'Vetro delle ante' : 'Vetro dei fissi'}</h2>
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
              <label className="grid min-w-0 gap-1 text-sm text-muted-foreground">
                Tipo
                <select className="h-11 w-full min-w-0 truncate rounded-md border bg-background px-2 text-base text-foreground"
                  value={tipi.includes(G.type) ? G.type : 'Altro'} onChange={e => sceltaVetro(kind, e.target.value)}>
                  {tipi.map(nome => <option key={nome} value={nome}>{nome}</option>)}
                </select>
              </label>
              <CampoNumero nonNegativo etichetta="€ al m²" passo="0.01" valore={G.p} onConferma={n => modifica(q => { q.glass[kind].p = n ?? 0 })} />
              {(G.type === 'Altro' || spessoreVetro(listino, G.type) === null) && (
                <CampoNumero nonNegativo etichetta="Spessore (mm)" passo="0.01" valore={G.t} onConferma={n => modifica(q => { q.glass[kind].t = n ?? 0 })} />
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {lista.length
                ? `${G.t} mm · ${lista.map(g => `${g.q} pz ${f0(g.w)}×${f0(g.h)}`).join(', ')} · ${eur(lista.reduce((a, g) => a + g.cost, 0))}`
                : kind === 'F' ? 'Nessun vetro fisso nel disegno.' : 'Nessuna anta nel disegno.'}
            </p>
          </div>
        )
      })}
    </div>
  )
}
