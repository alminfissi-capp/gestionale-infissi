'use client'

// Editor di una vetrina inox in 3 passi (Disegno, Progettazione, Costi), con lo stile di WinStudio e le
// stesse operazioni del programma originale. Il passo sta in ?passo= (spec 2026-12-12 editor in due fasi).
import { useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight, Check, CloudOff, Loader2, Redo2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { calcolaVetrina, prezzoUnitarioRiga } from '@/lib/inox/costi'
import { tubiDaSistemare } from '@/lib/inox/disponibili'
import { InoxEngine as E } from '@/lib/inox/motore'
import { formatEuro } from '@/lib/pricing'
import type { ProfiloCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { ListinoInox, VetrinaInoxRow } from '@/types/inox'
import CampoNumero from './CampoNumero'
import FaseDisegno from './FaseDisegno'
import FaseProgettazione from './FaseProgettazione'
import PassoCosti from './PassoCosti'
import { useVetrina, type StatoSalvataggio } from './useVetrina'
import Avvisi from './Avvisi'
import { passoDaParametro, type PassoEditor } from '@/lib/inox/passi'

const PASSI: { k: PassoEditor; nome: string; sotto: string }[] = [
  { k: 'disegno', nome: 'Disegno', sotto: 'forma, vetri, accessori' },
  { k: 'progettazione', nome: 'Progettazione', sotto: 'nodi e tubi' },
  { k: 'costi', nome: 'Costi', sotto: 'minuti, barre, prezzo' },
]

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
  /** Profili dell'archivio («tubo|finitura»): solo questi in progettazione */
  disponibili: string[]
}

// Da lg l'editor occupa esattamente l'altezza del <main> che scorre in LayoutShell (padding lg:p-6 = 3rem):
// testata e barra fisse, il passo riempie il resto e le fasi tengono fermo il disegno.
export default function EditorVetrina({ vetrina, progettoId, progettoNome, listino, profilo, disponibili }: PropsEditorVetrina) {
  const router = useRouter()
  const pathname = usePathname()
  const ricerca = useSearchParams()
  const passo = passoDaParametro(ricerca.get('passo'))
  const indice = PASSI.findIndex(x => x.k === passo)
  // Indietro: prima si salva l'ultima modifica, poi la scheda del progetto si ricarica (prezzi nuovi)
  const torna = async () => {
    await v.salvaSubito()
    router.push(`/rilievo/inox/${progettoId}`)
    router.refresh()
  }
  // Cambiando passo si torna in cima: chi scorre non e' la finestra ma il <main> di LayoutShell
  const vai = (k: PassoEditor) => { router.replace(`${pathname}?passo=${k}`, { scroll: false }); document.querySelector('main')?.scrollTo(0, 0) }

  const v = useVetrina({ id: vetrina.id, progetto: vetrina.progetto, minuti: vetrina.minuti, posizione: vetrina.posizione, quantita: vetrina.quantita, materiale: vetrina.materiale ?? 'inox' })
  const [selScelta, setSelC] = useState<number>(() => E.migrate(vetrina.progetto).frame.cols[0].rows[0].id)
  const selC = E.findCell(v.p, selScelta) ? selScelta : v.p.frame.cols[0].rows[0].id

  const prezzo = useMemo(() => (profilo ? prezzoUnitarioRiga(calcolaVetrina(v.p, v.minuti, profilo).voce.prezzo.imponibile) : null), [v.p, v.minuti, profilo])
  const elenco = useMemo(() => new Set(disponibili), [disponibili])
  const daSistemare = useMemo(() => tubiDaSistemare(v.p, elenco), [v.p, elenco])
  const avvisi = [
    ...v.calc.warn.map(w => w.replace('nel nodo', 'nella sezione')),
    ...daSistemare.map(t => t.motivo === 'non in archivio'
      ? `${t.etichetta}: non è nell'archivio (sceglilo tra i profili in elenco); il preventivo resta bloccato`
      : `${t.etichetta}: senza prezzo (scrivi il €/kg o il prezzo in archivio e «Aggiorna prezzi»); il preventivo resta bloccato`),
  ]

  return (
    <div className="lg:flex lg:h-[calc(100dvh-3rem)] lg:flex-col">
      <div className="shrink-0 border-b bg-white p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Button variant="outline" className="h-11 gap-1.5" onClick={() => void torna()}>
            <ArrowLeft className="h-4 w-4" /><span className="max-w-48 truncate">{progettoNome}</span>
          </Button>
          <label className="grid min-w-48 flex-1 gap-1 text-sm text-muted-foreground">
            Posizione / nome della vetrina
            <Input className="h-11 text-base text-foreground" value={v.posizione} placeholder="es. Ingresso negozio" onChange={e => v.setPosizione(e.target.value)} />
          </label>
          <div className="w-24">
            <CampoNumero etichetta="Quantità" valore={v.quantita} onConferma={n => v.setQuantita(Math.max(1, Math.round(n ?? 1)))} />
          </div>
          <div className="self-center"><Stato s={v.stato} /></div>
          <nav className="grid w-full grid-cols-3 gap-1.5 xl:w-auto">
            {PASSI.map((x, i) => (
              <button key={x.k} type="button" onClick={() => vai(x.k)}
                className={`flex h-11 items-center justify-center gap-2 rounded-lg border px-3 text-left ${x.k === passo ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${x.k === passo ? 'bg-red-600 text-white' : 'bg-slate-200'}`}>{i + 1}</span>
                <span className="text-sm font-semibold leading-tight">{x.nome}<span className={`hidden text-xs font-normal 2xl:block ${x.k === passo ? 'text-background/70' : 'text-muted-foreground'}`}>{x.sotto}</span></span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="p-2 sm:p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {passo === 'disegno' && <FaseDisegno v={v} listino={listino} elenco={elenco} selC={selC} onSeleziona={setSelC} avvisi={avvisi} />}
        {passo === 'progettazione' && <FaseProgettazione v={v} avvisi={avvisi} elenco={elenco} />}
        {passo === 'costi' && <div className="mx-auto max-w-[1500px] space-y-4"><Avvisi avvisi={avvisi} /><PassoCosti v={v} profilo={profilo} /></div>}
      </div>

      <div className="sticky bottom-0 z-20 shrink-0 border-t bg-white/95 p-3 backdrop-blur">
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
