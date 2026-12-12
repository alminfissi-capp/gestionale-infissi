'use client'

// Listino inox dell'organizzazione (Rilievi e progettazione -> Impostazioni). Ogni progetto
// inox ne prende una copia quando nasce: cambiarlo qui non tocca i progetti gia' fatti.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getListinoInox, salvaListinoInox } from '@/actions/inox'
import { InoxEngine as E, type Finitura, type ModoAccessorio } from '@/lib/inox/motore'
import SceltaTubo from './SceltaTubo'
import type { ListinoInox as Listino } from '@/types/inox'

export const MODI_ACCESSORIO: Record<ModoAccessorio, string> = { v: 'per lavoro', a: 'per anta', p: 'per porta', d: 'per doppia anta', f: 'per fisso' }

const num = (s: string) => { const n = Number(s.replace(',', '.')); return Number.isFinite(n) ? n : 0 }

function Campo({ etichetta, valore, onCambia, passo = '0.01' }: { etichetta: string; valore: number; onCambia: (n: number) => void; passo?: string }) {
  return (
    <label className="grid gap-1 text-sm text-muted-foreground">
      {etichetta}
      <Input type="number" step={passo} className="h-11 text-base" value={valore} onChange={e => onCambia(num(e.target.value))} />
    </label>
  )
}

export default function ListinoInox() {
  const [l, setL] = useState<Listino | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [nuovoTubo, setNuovoTubo] = useState<{ k: string; f: Finitura }>({ k: '40x40x2', f: 'sat' })

  useEffect(() => {
    let annullato = false
    getListinoInox().then(r => {
      if (annullato) return
      if ('errore' in r) toast.error(r.errore)
      else setL(r)
    })
    return () => { annullato = true }
  }, [])

  if (!l) return <div className="flex justify-center p-8"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>

  const cambia = (fn: (x: Listino) => void) => setL(prev => { if (!prev) return prev; const x = E.util.clone(prev); fn(x); return x })
  const salva = async () => {
    setSalvando(true)
    const r = await salvaListinoInox(l)
    setSalvando(false)
    if ('errore' in r) toast.error(r.errore)
    else toast.success('Listino inox salvato')
  }
  const forzati = Object.entries(l.prices.over).sort(([a], [b]) => a.localeCompare(b))

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <p className="text-sm text-muted-foreground">
        Ogni progetto inox nuovo prende una copia di questo listino. I progetti già fatti restano com&apos;erano finché non premi «Aggiorna prezzi dal listino» nel progetto.
      </p>

      <section className="rounded-lg border bg-white p-4 space-y-3">
        <h2 className="font-semibold">Tubolari</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo etichetta="€/kg satinato" valore={l.prices.kg.sat} onCambia={n => cambia(x => { x.prices.kg.sat = n })} />
          <Campo etichetta="€/kg grezzo" valore={l.prices.kg.grezzo} onCambia={n => cambia(x => { x.prices.kg.grezzo = n })} />
          <Campo etichetta="Guarnizione €/m" valore={l.prices.gasket} onCambia={n => cambia(x => { x.prices.gasket = n })} />
        </div>
        <h3 className="pt-2 text-sm font-medium text-muted-foreground">Prezzi al metro da offerta (sostituiscono peso × €/kg)</h3>
        <div className="space-y-2">
          {forzati.map(([chiave, prezzo]) => {
            const [k, f] = chiave.split('|') as [string, Finitura]
            return (
              <div key={chiave} className="flex flex-wrap items-center gap-2">
                <span className="min-w-40 font-medium">{E.util.kname(k)} {E.util.finName(f)}</span>
                <Input type="number" step="0.001" className="h-11 w-32 text-base" value={prezzo} aria-label="€ al metro"
                  onChange={e => cambia(x => { x.prices.over[chiave] = num(e.target.value) })} />
                <span className="text-sm text-muted-foreground">€/m</span>
                <Button variant="ghost" size="icon" aria-label="Togli" onClick={() => cambia(x => { delete x.prices.over[chiave] })}><Trash2 className="size-4" /></Button>
              </div>
            )
          })}
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <SceltaTubo valore={nuovoTubo.k} onCambia={k => setNuovoTubo(t => ({ ...t, k }))} aria-label="Tubo" />
            <select className="h-11 rounded-md border bg-background px-2 text-base" value={nuovoTubo.f} aria-label="Finitura"
              onChange={e => setNuovoTubo(t => ({ ...t, f: e.target.value as Finitura }))}>
              <option value="sat">satinato</option><option value="grezzo">grezzo</option>
            </select>
            <Button variant="outline" className="h-11" onClick={() => cambia(x => {
              const c = E.CAT[nuovoTubo.k]
              x.prices.over[`${nuovoTubo.k}|${nuovoTubo.f}`] = Math.round((c ? c.kg * x.prices.kg[nuovoTubo.f] : 0) * 1000) / 1000
            })}><Plus className="size-4 mr-1" />Aggiungi prezzo al metro</Button>
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-white p-4 space-y-3">
        <h2 className="font-semibold">Vetri (€/m²)</h2>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {E.GLASS.map(([nome]) => (
            <Campo key={nome} etichetta={nome} valore={l.vetri[nome] ?? 0} onCambia={n => cambia(x => { x.vetri[nome] = n })} />
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-white p-4 space-y-3">
        <h2 className="font-semibold">Accessori</h2>
        <div className="space-y-3">
          {l.acc.map((a, i) => (
            <div key={i} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[8rem_1fr_auto]">
              <Input className="h-11 text-base" placeholder="Codice" value={a.c} onChange={e => cambia(x => { x.acc[i].c = e.target.value })} />
              <Input className="h-11 text-base" placeholder="Descrizione" value={a.d} onChange={e => cambia(x => { x.acc[i].d = e.target.value })} />
              <Button variant="ghost" size="icon" aria-label="Togli accessorio" onClick={() => cambia(x => { x.acc.splice(i, 1) })}><Trash2 className="size-4" /></Button>
              <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                <Input type="number" className="h-11 w-20 text-base" aria-label="Quantità" value={a.q} onChange={e => cambia(x => { x.acc[i].q = num(e.target.value) })} />
                <select className="h-11 rounded-md border bg-background px-2 text-base" value={a.m} aria-label="Per"
                  onChange={e => cambia(x => { x.acc[i].m = e.target.value as ModoAccessorio })}>
                  {Object.entries(MODI_ACCESSORIO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                </select>
                <Input type="number" step="0.01" className="h-11 w-32 text-base" aria-label="Prezzo" value={a.p} onChange={e => cambia(x => { x.acc[i].p = num(e.target.value) })} />
                <span className="text-sm text-muted-foreground">€ cad.</span>
              </div>
            </div>
          ))}
          <Button variant="outline" className="h-11" onClick={() => cambia(x => { x.acc.push({ c: '', d: 'Nuovo accessorio', q: 1, m: 'v', p: 0 }) })}>
            <Plus className="size-4 mr-1" />Aggiungi accessorio
          </Button>
        </div>
      </section>

      <details className="rounded-lg border bg-white p-4">
        <summary className="cursor-pointer font-semibold">Taglio barre</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Campo etichetta="Barra (mm)" passo="1" valore={l.cut.bar} onCambia={n => cambia(x => { x.cut.bar = n })} />
          <Campo etichetta="Lama (mm)" passo="0.5" valore={l.cut.kerf} onCambia={n => cambia(x => { x.cut.kerf = n })} />
          <Campo etichetta="Intestatura (mm)" passo="1" valore={l.cut.trim} onCambia={n => cambia(x => { x.cut.trim = n })} />
          <Campo etichetta="Sfrido minimo utile (mm)" passo="1" valore={l.cut.rem} onCambia={n => cambia(x => { x.cut.rem = n })} />
        </div>
        <label className="mt-3 flex items-center gap-3">
          <input type="checkbox" className="size-5" checked={l.cut.full == 1} onChange={e => cambia(x => { x.cut.full = e.target.checked ? 1 : 0 })} />
          Conta le barre intere (altrimenti solo i metri usati)
        </label>
      </details>

      <div className="sticky bottom-0 flex justify-end bg-gradient-to-t from-white pt-4">
        <Button className="h-11" onClick={salva} disabled={salvando}>
          {salvando ? <Loader2 className="size-4 mr-1 animate-spin" /> : <Save className="size-4 mr-1" />}Salva listino
        </Button>
      </div>
    </div>
  )
}
