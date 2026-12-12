'use client'

// Editor di una vetrina inox in 4 passi (Forma, Tubi, Vetri e accessori, Costi), con lo stile di
// WinStudio e le stesse operazioni del programma originale. Il passo sta in ?passo= .
import { useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CloudOff, Loader2, Redo2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { calcolaVetrina, prezzoUnitarioRiga } from '@/lib/inox/costi'
import { InoxEngine as E } from '@/lib/inox/motore'
import { formatEuro } from '@/lib/pricing'
import type { ProfiloCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { ListinoInox, VetrinaInoxRow } from '@/types/inox'
import CampoNumero from './CampoNumero'
import PassoForma from './PassoForma'
import PassoTubi from './PassoTubi'
import PassoVetri from './PassoVetri'
import PassoCosti from './PassoCosti'
import { useVetrina, type StatoSalvataggio } from './useVetrina'

const PASSI = [
  { k: 'forma', nome: 'Forma', sotto: 'fissi e ante' },
  { k: 'tubi', nome: 'Tubi', sotto: 'le sezioni' },
  { k: 'vetri', nome: 'Vetri e accessori', sotto: 'vetri, ferramenta' },
  { k: 'costi', nome: 'Costi', sotto: 'minuti, barre, prezzo' },
] as const
type Passo = (typeof PASSI)[number]['k']

function Stato({ s }: { s: StatoSalvataggio }) {
  if (s === 'salvato') return <span className="flex items-center gap-1 text-sm text-emerald-700"><Check className="size-4" />Salvato</span>
  if (s === 'errore') return <span className="flex items-center gap-1 text-sm text-destructive"><CloudOff className="size-4" />Non salvato</span>
  return <span className="flex items-center gap-1 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Salvataggio…</span>
}

export interface PropsEditorVetrina {
  vetrina: VetrinaInoxRow
  progettoId: string
  progettoNome: string
  listino: ListinoInox
  profilo: ProfiloCalcolo | null
}

export default function EditorVetrina({ vetrina, progettoId, progettoNome, listino, profilo }: PropsEditorVetrina) {
  const router = useRouter()
  const pathname = usePathname()
  const ricerca = useSearchParams()
  const passo: Passo = (PASSI.find(x => x.k === ricerca.get('passo'))?.k ?? 'forma')
  const indice = PASSI.findIndex(x => x.k === passo)
  // Indietro: prima si salva l'ultima modifica, poi la scheda del progetto si ricarica (prezzi nuovi)
  const torna = async () => {
    await v.salvaSubito()
    router.push(`/rilievo/inox/${progettoId}`)
    router.refresh()
  }
  const vai = (k: Passo) => { router.replace(`${pathname}?passo=${k}`, { scroll: false }); window.scrollTo(0, 0) }

  const v = useVetrina({ id: vetrina.id, progetto: vetrina.progetto, minuti: vetrina.minuti, posizione: vetrina.posizione, quantita: vetrina.quantita })
  const [selScelta, setSelC] = useState<number>(() => E.migrate(vetrina.progetto).frame.cols[0].rows[0].id)
  const selC = E.findCell(v.p, selScelta) ? selScelta : v.p.frame.cols[0].rows[0].id

  const prezzo = useMemo(() => (profilo ? prezzoUnitarioRiga(calcolaVetrina(v.p, v.minuti, profilo).voce.prezzo.imponibile) : null), [v.p, v.minuti, profilo])
  const avvisi = v.calc.warn.map(w => w.replace('nel nodo', 'nella sezione'))

  return (
    <div>
      <div className="space-y-3 border-b bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void torna()}>
            <ArrowLeft className="h-4 w-4" />{progettoNome}
          </Button>
          <Stato s={v.stato} />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid flex-1 gap-1 text-sm text-muted-foreground">
            Posizione / nome della vetrina
            <Input className="h-11 text-base text-foreground" value={v.posizione} placeholder="es. Ingresso negozio" onChange={e => v.setPosizione(e.target.value)} />
          </label>
          <div className="w-28">
            <CampoNumero etichetta="Quantità" valore={v.quantita} onConferma={n => v.setQuantita(Math.max(1, Math.round(n ?? 1)))} />
          </div>
        </div>
        <nav className="grid grid-cols-4 gap-1.5">
          {PASSI.map((x, i) => (
            <button key={x.k} type="button" onClick={() => vai(x.k)}
              className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center sm:flex-row sm:text-left ${x.k === passo ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full font-bold ${x.k === passo ? 'bg-red-600 text-white' : 'bg-slate-200'}`}>{i + 1}</span>
              <span className="text-sm font-semibold leading-tight">{x.nome}<span className={`hidden text-xs font-normal sm:block ${x.k === passo ? 'text-background/70' : 'text-muted-foreground'}`}>{x.sotto}</span></span>
            </button>
          ))}
        </nav>
      </div>

      <div className="mx-auto max-w-[1500px] space-y-4 p-3 sm:p-4">
        {avvisi.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /><p><b>Da controllare:</b> {avvisi.join(' · ')}</p>
          </div>
        )}
        {passo === 'forma' && <PassoForma v={v} selC={selC} onSeleziona={setSelC} />}
        {passo === 'tubi' && <PassoTubi v={v} />}
        {passo === 'vetri' && <PassoVetri v={v} listino={listino} />}
        {passo === 'costi' && <PassoCosti v={v} profilo={profilo} />}
      </div>

      <div className="sticky bottom-0 z-20 border-t bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center gap-2">
          <Button variant="outline" className="h-11" disabled={indice === 0} onClick={() => vai(PASSI[indice - 1].k)}><ArrowLeft className="size-4 sm:mr-1" /><span className="hidden sm:inline">Indietro</span></Button>
          <Button variant="outline" size="icon" className="size-11" aria-label="Annulla" disabled={!v.puoAnnullare} onClick={v.annulla}><Undo2 className="size-4" /></Button>
          <Button variant="outline" size="icon" className="size-11" aria-label="Ripeti" disabled={!v.puoRipetere} onClick={v.ripeti}><Redo2 className="size-4" /></Button>
          <div className="ml-auto text-right leading-tight">
            <p className="text-xs text-muted-foreground">Imponibile{v.quantita > 1 ? ' cad.' : ''}</p>
            <p className="text-lg font-bold tabular-nums">{prezzo === null ? '—' : formatEuro(prezzo)}</p>
          </div>
          {indice < PASSI.length - 1 && <Button className="h-11" onClick={() => vai(PASSI[indice + 1].k)}>Avanti<ArrowRight className="size-4 ml-1" /></Button>}
        </div>
      </div>
    </div>
  )
}
