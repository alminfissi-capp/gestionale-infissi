'use client'

// Passo 3 · Vetri e accessori: vetro delle ante e dei fissi (tipo, spessore, €/m² dal listino del
// progetto), guarnizione, accessori con moltiplicatore. Come PASSO 3 del programma originale.
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InoxEngine as E, type ModoAccessorio } from '@/lib/inox/motore'
import type { ListinoInox } from '@/types/inox'
import { MODI_ACCESSORIO } from '../ListinoInox'
import CampoNumero from './CampoNumero'
import type { Vetrina } from './useVetrina'

const { f0, f1, eur } = E.util

export default function PassoVetri({ v, listino }: { v: Vetrina; listino: ListinoInox }) {
  const { p, calc, modifica } = v
  const [dalListino, setDalListino] = useState('')

  const sceltaVetro = (kind: 'A' | 'F', nome: string) => {
    const g = E.GLASS.find(x => x[0] === nome)
    if (!g) return
    modifica(q => {
      const G = q.glass[kind]
      G.type = g[0]
      if (g[1]) G.t = g[1]
      const prezzo = listino.vetri[g[0]]
      if (typeof prezzo === 'number' && Number.isFinite(prezzo)) G.p = prezzo
      for (const id of kind === 'A' ? (['TA'] as const) : (['TF', 'MF'] as const)) E.centerGlass(q, id)
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        {(['A', 'F'] as const).map(kind => {
          const G = p.glass[kind]
          const lista = calc.glass.list.filter(g => g.kind === kind)
          return (
            <div key={kind} className="space-y-3 rounded-xl border bg-white p-4">
              <h2 className="font-semibold">{kind === 'A' ? 'Vetro delle ante' : 'Vetro dei fissi'}</h2>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-sm text-muted-foreground">
                  Tipo
                  <select className="h-11 rounded-md border bg-background px-2 text-base text-foreground"
                    value={E.GLASS.some(g => g[0] === G.type) ? G.type : 'Altro'} onChange={e => sceltaVetro(kind, e.target.value)}>
                    {E.GLASS.map(([nome]) => <option key={nome} value={nome}>{nome}</option>)}
                  </select>
                </label>
                <CampoNumero nonNegativo etichetta="€ al m²" passo="0.01" valore={G.p} onConferma={n => modifica(q => { q.glass[kind].p = n ?? 0 })} />
                {(G.type === 'Altro' || !E.GLASS.find(g => g[0] === G.type)?.[1]) && (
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
        <div className="space-y-2 rounded-xl border bg-white p-4">
          <h2 className="font-semibold">Guarnizione</h2>
          <div className="max-w-40"><CampoNumero nonNegativo etichetta="€ al metro" passo="0.01" valore={p.prices.gasket} onConferma={n => modifica(q => { q.prices.gasket = n ?? 0 })} /></div>
          <p className="text-sm text-muted-foreground">{f1(calc.gask.m)} m in totale (due lati del vetro) · {eur(calc.gask.cost)}</p>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border bg-white p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Accessori</h2>
          <span className="font-semibold tabular-nums">{eur(calc.mAcc)}</span>
        </div>
        {calc.acc.map((a, i) => (
          <div key={i} className={`space-y-2 rounded-lg border p-2 ${+a.q > 0 ? '' : 'opacity-60'}`}>
            <div className="flex items-center gap-2">
              <input type="checkbox" className="size-5 shrink-0" aria-label="Usa" checked={+a.q > 0}
                onChange={e => { const on = e.target.checked; modifica(q => { const x = q.acc[i]; if (on) x.q = x.q0 || 1; else { x.q0 = x.q; x.q = 0 } }) }} />
              <Input className="h-11 flex-1 text-base" value={a.d} aria-label="Descrizione" onChange={e => { const d = e.target.value; modifica(q => { q.acc[i].d = d }, { storia: false }) }} />
              <span className="w-24 shrink-0 text-right font-medium tabular-nums">{eur(a.tot)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-7">
              <div className="w-20"><CampoNumero nonNegativo valore={a.q} onConferma={n => modifica(q => { q.acc[i].q = n ?? 0 })} /></div>
              <select className="h-11 rounded-md border bg-background px-2 text-base" value={a.m} aria-label="Per"
                onChange={e => { const m = e.target.value as ModoAccessorio; modifica(q => { q.acc[i].m = m }) }}>
                {Object.entries(MODI_ACCESSORIO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
              <div className="w-28"><CampoNumero nonNegativo passo="0.01" valore={a.p} onConferma={n => modifica(q => { q.acc[i].p = n ?? 0 })} /></div>
              <span className="text-sm text-muted-foreground">= {a.qt} pz</span>
              <Button variant="ghost" size="icon" className="ml-auto" aria-label="Togli accessorio" onClick={() => modifica(q => { q.acc.splice(i, 1) })}><Trash2 className="size-4" /></Button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <select className="h-11 min-w-0 flex-1 rounded-md border bg-background px-2 text-base" value={dalListino} aria-label="Accessorio dal listino"
            onChange={e => setDalListino(e.target.value)}>
            <option value="">Riga vuota</option>
            {listino.acc.map((a, i) => <option key={i} value={String(i)}>{a.c ? `${a.c} – ` : ''}{a.d}</option>)}
          </select>
          <Button variant="outline" className="h-11" onClick={() => {
            const scelto = dalListino === '' ? null : listino.acc[Number(dalListino)]
            modifica(q => { q.acc.push(scelto ? E.util.clone(scelto) : { c: '', d: 'Nuovo accessorio', q: 1, m: 'v', p: 0 }) })
          }}><Plus className="size-4 mr-1" />Aggiungi accessorio</Button>
        </div>
      </div>
    </div>
  )
}
