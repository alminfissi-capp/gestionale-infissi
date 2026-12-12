'use client'

// Accessori della vetrina (Fase 1): usa/non usa, descrizione, quantità, "per", prezzo; aggiunta dall'archivio.
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InoxEngine as E, type ModoAccessorio } from '@/lib/inox/motore'
import type { ListinoInox } from '@/types/inox'
import { MODI_ACCESSORIO } from '../archivio/modi'
import CampoNumero from './CampoNumero'
import type { Vetrina } from './useVetrina'

const { eur } = E.util

export default function ElencoAccessori({ v, listino }: { v: Vetrina; listino: ListinoInox }) {
  const { calc, modifica } = v
  const [dalListino, setDalListino] = useState('')
  return (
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
        <select className="h-11 min-w-0 flex-1 rounded-md border bg-background px-2 text-base" value={dalListino} aria-label="Accessorio dall'archivio"
          onChange={e => setDalListino(e.target.value)}>
          <option value="">Riga vuota</option>
          {listino.acc.length > 0 && <option disabled>— dall&apos;archivio —</option>}
          {listino.acc.map((a, i) => <option key={i} value={String(i)}>{a.c ? `${a.c} – ` : ''}{a.d}</option>)}
        </select>
        <Button variant="outline" className="h-11" onClick={() => {
          const scelto = dalListino === '' ? null : listino.acc[Number(dalListino)]
          modifica(q => { q.acc.push(scelto ? E.util.clone(scelto) : { c: '', d: 'Nuovo accessorio', q: 1, m: 'v', p: 0 }) })
        }}><Plus className="size-4 mr-1" />Aggiungi accessorio</Button>
      </div>
    </div>
  )
}
