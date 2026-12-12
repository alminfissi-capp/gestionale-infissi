'use client'

// Fase 2 · Progettazione: la sezione (nodo) scelta al centro, ferma, con tubi trascinabili; a sinistra
// i nodi usati e i loro tubi (tubo e finitura uno per uno), a destra il tubo selezionato, il vetro,
// la guarnizione, quote e contatti. Ogni modifica si vede subito sul disegno e sul prezzo in basso.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InoxEngine as E, type Finitura, type NodoId, type ProgettoInox, type Ruolo } from '@/lib/inox/motore'
import SceltaTubo from '../SceltaTubo'
import CampoNumero from './CampoNumero'
import DisegnoSezione, { type Vista } from './DisegnoSezione'
import Avvisi from './Avvisi'
import Guarnizione from './Guarnizione'
import VetroNodo from './VetroNodo'
import { finituraGenerale, nodiDaMostrare } from '@/lib/inox/finitura'
import { tastiAlDisegno } from '@/lib/inox/tasti'
import type { Vetrina } from './useVetrina'

const COLORI_RUOLO: Record<Ruolo, string> = { telaio: '#6d7f8d', anta: '#a9b5bf', fermavetro: '#d7dee3', montante: '#8794a0', riporto: '#e0a526' }

const sovrapposti = (p: ProgettoInox, node: NodoId) => E.contacts(E.nodeRects(p, node), p.view.tolMax).some(c => c.t === 'int')

function Riga({ a, b }: { a: string; b: string }) {
  return <div className="flex justify-between gap-3 border-b py-1.5 text-sm"><span className="text-muted-foreground">{a}</span><b className="tabular-nums">{b}</b></div>
}

export default function FaseProgettazione({ v, avvisi }: { v: Vetrina; avvisi: string[] }) {
  const { p, modifica } = v
  const usati = nodiDaMostrare(p)
  const [nodoScelto, setNodo] = useState<NodoId>('TA')
  const node = usati.includes(nodoScelto) ? nodoScelto : usati[0]
  const [sel, setSel] = useState<number | null>(null)
  const [viste, setViste] = useState<Partial<Record<NodoId, Vista>>>({})
  const onVista = (vista: Vista) => setViste(x => ({ ...x, [node]: vista }))
  const [nuovo, setNuovo] = useState<{ role: Ruolo; k: string }>({ role: E.NODES[node].roles[0], k: '20x20x1.5' })
  // Finitura del tubo nuovo: quella generale (satinato se miste), finche' non la si sceglie
  const [finScelta, setFinScelta] = useState<Finitura | null>(null)
  const generale = finituraGenerale(p)
  const finNuovo: Finitura = finScelta ?? (generale === 'miste' ? 'sat' : generale)
  const ruoloNuovo = E.NODES[node].roles.includes(nuovo.role) ? nuovo.role : E.NODES[node].roles[0]

  const items = p.nodes[node].items
  const avvisaSovrapposti = (q: ProgettoInox) => {
    if (sovrapposti(q, node)) toast('Il tubo ora si sovrappone a un altro (zona tratteggiata rossa): trascinalo nel disegno per sistemarlo.')
  }
  const cambiaItem = (id: number, fn: (it: ProgettoInox['nodes']['TA']['items'][number]) => void, controlla = false) => {
    const q = E.util.clone(p)
    const it = q.nodes[node].items.find(i => i.id === id)
    if (!it) return
    fn(it)
    modifica(b => { const x = b.nodes[node].items.find(i => i.id === id); if (x) fn(x) })
    if (controlla) avvisaSovrapposti(q)
  }

  // Frecce (0,5 mm, Maiusc 5 mm) e Canc sul tubo scelto
  useEffect(() => {
    const tasti = (e: KeyboardEvent) => {
      if (!tastiAlDisegno((document.activeElement as HTMLElement | null)?.tagName)) return
      if (sel === null || !p.nodes[node].items.some(i => i.id === sel)) return
      const st = e.shiftKey ? 5 : 0.5
      const mv = ({ ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] } as Record<string, [number, number]>)[e.key]
      if (mv) {
        e.preventDefault()
        modifica(q => { const i = q.nodes[node].items.find(x => x.id === sel); if (i) { i.x = E.util.r2(i.x + mv[0]); i.y = E.util.r2(i.y + mv[1]) } })
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        modifica(q => { q.nodes[node].items = q.nodes[node].items.filter(x => x.id !== sel) })
        setSel(null)
      }
    }
    window.addEventListener('keydown', tasti)
    return () => window.removeEventListener('keydown', tasti)
  }, [sel, node, p, modifica])

  const rects = E.nodeRects(p, node)
  const copiati = [...new Set(rects.filter(r => r.gen && !r.glass).map(r => r.lab ?? ''))]
  const P = E.params(p), f1 = E.util.f1
  const g = E.gasket(p, node)
  const contatti = E.contacts(rects, p.view.tolMax)
  const nome = (r: (typeof contatti)[number]['a']) => (r.glass ? 'vetro' : r.lab ?? '')

  const scelto = items.find(i => i.id === sel) ?? null
  // Taglio, ruota, elimina, lato del riporto: nel pannello a destra e, sotto lg, anche nella riga del tubo
  const comandiTubo = (it: (typeof items)[number]) => (
    <div className="grid grid-cols-2 gap-2">
      <select className="col-span-2 h-11 rounded-md border bg-background px-2 text-base" value={it.cut} aria-label="Taglio"
        onChange={e => { const c = e.target.value as '45' | '90'; cambiaItem(it.id, x => { x.cut = c }) }}>
        <option value="45">taglio 45°</option><option value="90">taglio 90°</option>
      </select>
      <Button variant="outline" className="h-11" onClick={() => cambiaItem(it.id, x => { x.rot = x.rot ? 0 : 1 }, true)}>Ruota</Button>
      <Button variant="outline" className="h-11 text-destructive" onClick={() => { modifica(q => { q.nodes[node].items = q.nodes[node].items.filter(y => y.id !== it.id) }); setSel(null) }}>Elimina</Button>
      {it.role === 'riporto' && (
        <select className="col-span-2 h-11 rounded-md border bg-background px-2 text-base" value={it.side === 'DX' ? 'DX' : 'SX'} aria-label="Lato"
          onChange={e => { const sd = e.target.value as 'SX' | 'DX'; cambiaItem(it.id, x => { x.side = sd }) }}>
          <option value="SX">saldata all&apos;anta sinistra</option><option value="DX">saldata all&apos;anta destra</option>
        </select>
      )}
    </div>
  )

  return (
    // Da xl tre colonne (sezioni | nodo | tubo scelto); tra lg e xl, con la barra laterale aperta, le tre
    // colonne lascerebbero il nodo largo pochi centimetri: nodo a sinistra, i due pannelli impilati a destra.
    <div className="group/fase gap-3 lg:grid lg:h-full lg:grid-cols-[3fr_2fr] lg:grid-rows-2 xl:grid-cols-[minmax(16rem,1fr)_2fr_minmax(16rem,1fr)] xl:grid-rows-1">
      {/* Centro (primo nel DOM per lo sticky sotto lg): la sezione ferma */}
      <div className="sticky top-0 z-10 h-[min(45dvh,22rem)] group-has-[input:focus]/fase:static max-lg:landscape:static flex flex-col gap-1 bg-slate-50 lg:static lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-full lg:min-h-0 xl:col-start-2 xl:row-span-1">
        <DisegnoSezione v={v} node={node} sel={sel} onSel={setSel} vista={viste[node]} onVista={onVista} className="min-h-0 flex-1" />
        <p className="shrink-0 text-xs text-muted-foreground lg:hidden">Trascina i tubi col dito, il fondo per spostare la vista; pulsanti in alto per lo zoom.</p>
        <p className="hidden shrink-0 text-xs text-muted-foreground lg:block">Trascina i tubi e il vetro. Trascina il fondo per spostare la vista, rotella o pulsanti per lo zoom. Frecce per spostare il tubo scelto di 0,5 mm (Maiusc: 5 mm).</p>
      </div>

      {/* Sinistra: nodi e tubi */}
      <div className="mt-3 space-y-3 lg:col-start-2 lg:row-start-1 lg:mt-0 lg:min-h-0 lg:overflow-y-auto lg:pr-1 xl:col-start-1">
        <div className="space-y-2 rounded-xl border bg-white p-3">
          <h2 className="font-semibold">Sezioni</h2>
          <div className="flex flex-wrap gap-1.5">
            {usati.map(k => (
              <button key={k} type="button" onClick={() => { setNodo(k); setSel(null); setFinScelta(null) }}
                className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${k === node ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
                {E.NODES[k].name}
              </button>
            ))}
          </div>
          <p className="rounded-lg border-l-4 border-red-600 bg-slate-50 p-2 text-sm text-muted-foreground">{E.NODES[node].help}</p>
        </div>

        <div className="space-y-2 rounded-xl border bg-white p-3">
          <h2 className="font-semibold">Tubi di questa sezione</h2>
          {items.length === 0 && <p className="text-sm text-muted-foreground">In questa sezione non ci sono tubi tuoi: aggiungine uno qui sotto.</p>}
          {items.map(i => (
            <div key={i.id} onClick={e => { if (!(e.target as Element).closest('select,button,input')) setSel(i.id) }}
              className={`cursor-pointer space-y-2 rounded-lg border p-2 ${i.id === sel ? 'border-red-600 bg-red-50' : ''}`}>
              <div className="flex items-center gap-2 text-sm font-medium">
                <i className="size-3 rounded-sm border" style={{ background: COLORI_RUOLO[i.role] }} />{E.ROLES[i.role]}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SceltaTubo valore={i.k} aria-label="Tubo" onCambia={k => { setSel(i.id); cambiaItem(i.id, it => { it.k = k }, true) }} />
                <select className="h-11 rounded-md border bg-background px-2 text-base" value={i.fin} aria-label="Finitura"
                  onChange={e => { const f = e.target.value as Finitura; cambiaItem(i.id, it => { it.fin = f }) }}>
                  <option value="sat">satinato</option><option value="grezzo">grezzo</option>
                </select>
              </div>
              {i.id === sel && <div className="lg:hidden">{comandiTubo(i)}</div>}
            </div>
          ))}
          {copiati.length > 0 && <p className="text-sm text-muted-foreground">Copiati da altre sezioni: {copiati.join(', ')}.</p>}

          <div className="space-y-2 border-t pt-3">
            <h3 className="text-sm font-medium text-muted-foreground">Aggiungi un tubo</h3>
            <div className="grid grid-cols-2 gap-2">
              <select className="h-11 rounded-md border bg-background px-2 text-base" value={ruoloNuovo} aria-label="Ruolo"
                onChange={e => setNuovo(n => ({ ...n, role: e.target.value as Ruolo }))}>
                {E.NODES[node].roles.map(r => <option key={r} value={r}>{E.ROLES[r]}</option>)}
              </select>
              <select className="h-11 rounded-md border bg-background px-2 text-base" value={finNuovo} aria-label="Finitura"
                onChange={e => setFinScelta(e.target.value as Finitura)}>
                <option value="sat">satinato</option><option value="grezzo">grezzo</option>
              </select>
              <SceltaTubo className="col-span-2" valore={nuovo.k} aria-label="Tubo" onCambia={k => setNuovo(n => ({ ...n, k }))} />
            </div>
            <Button variant="outline" className="h-11 w-full" onClick={() => {
              const vv = viste[node] ?? { x: 0, y: 0, w: 100, h: 60 }
              const id = E.newId(p)
              const role = ruoloNuovo
              modifica(q => {
                q.nodes[node].items.push({
                  id, k: nuovo.k, fin: finNuovo, x: Math.round(vv.x + vv.w * 0.15), y: Math.round(vv.y + vv.h * 0.15), rot: 0, role,
                  cut: role === 'anta' || role === 'telaio' ? '45' : '90', ...(role === 'riporto' ? { side: 'SX' as const, ded: 0 } : {}),
                })
              })
              setSel(id)
              toast('Tubo aggiunto in alto a sinistra nel disegno: trascinalo al suo posto.')
            }}><Plus className="size-4 mr-1" />Aggiungi tubo</Button>
          </div>
        </div>
      </div>

      {/* Destra: tubo scelto, vetro, guarnizione, quote e contatti */}
      <div className="mt-3 space-y-3 lg:col-start-2 lg:row-start-2 lg:mt-0 lg:min-h-0 lg:overflow-y-auto lg:pr-1 xl:col-start-3 xl:row-start-1">
        <Avvisi avvisi={avvisi} />
        <div className="space-y-2 rounded-xl border bg-white p-3">
          <h2 className="font-semibold">Tubo selezionato</h2>
          {!scelto && <p className="text-sm text-muted-foreground">Tocca un tubo nel disegno o nell&apos;elenco.</p>}
          {scelto && (
            <>
              <p className="text-sm"><b>{E.util.kname(scelto.k)}</b> · {E.ROLES[scelto.role]} · {scelto.fin === 'grezzo' ? 'grezzo' : 'satinato'}</p>
              <p className="text-sm text-muted-foreground tabular-nums">x {f1(scelto.x)} · y {f1(scelto.y)} mm{scelto.rot ? ' · ruotato' : ''}</p>
              {comandiTubo(scelto)}
            </>
          )}
        </div>
        <VetroNodo v={v} node={node} />
        <Guarnizione v={v} />
        <div className="space-y-1 rounded-xl border bg-white p-4">
          <h2 className="mb-1 font-semibold">Quote della sezione</h2>
          {node === 'TA' && <><Riga a="Dal bordo del telaio al bordo dell'anta" b={`${f1(P.AT)} mm`} /><Riga a="Dal bordo dell'anta al bordo del vetro" b={`${f1(P.dgA)} mm`} /></>}
          {node === 'TF' && <Riga a="Dal bordo del telaio al bordo del vetro" b={`${f1(P.gT)} mm`} />}
          {node === 'MF' && <Riga a="Dal centro del montante al bordo del vetro" b={`${f1(P.gM)} mm`} />}
          {node === 'MA' && <CampoNumero etichetta="Dal centro del montante al bordo dell'anta (mm)" passo="0.5" valore={p.nodes.MA.A} onConferma={n => modifica(q => { q.nodes.MA.A = n ?? 0 })} />}
          {node === 'AA' && <CampoNumero etichetta="Spazio tra le due ante (mm)" passo="0.5" valore={p.frame.gCen} onConferma={n => modifica(q => { q.frame.gCen = n ?? 0 })} />}
          {(g.up != null || g.dn != null) && <Riga a="Guarnizioni sopra / sotto il vetro" b={`${g.up != null ? f1(g.up) : '–'} / ${g.dn != null ? f1(g.dn) : '–'} mm`} />}
          <h3 className="pt-3 text-sm font-medium text-muted-foreground">Contatti e giochi</h3>
          <table className="w-full text-sm">
            <tbody>
              {contatti.map((c, i) => (
                <tr key={i} className="border-b">
                  <td className={`py-1 pr-2 ${c.t === 'gap' ? '' : 'text-red-600'} ${c.t === 'int' ? 'font-bold' : ''}`}>{c.t === 'con' ? 'tocca' : c.t === 'int' ? 'si sovrappone' : 'gioco'}</td>
                  <td className="py-1">{nome(c.a)} ↔ {nome(c.b)}</td>
                  <td className="py-1 text-right tabular-nums">{c.t === 'con' ? f1(c.len ?? 0) : c.t === 'gap' ? f1(c.g ?? 0) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
