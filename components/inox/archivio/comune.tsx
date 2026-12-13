'use client'

// Pezzi comuni alle tabelle dell'archivio inox: miniatura, prezzo ESP con data, stato del codice.
import { toast } from 'sonner'
import { AlertTriangle, Check } from 'lucide-react'
import CampoNumero from '@/components/inox/editor/CampoNumero'
import { prezzoCatalogoInox } from '@/actions/inox-archivio'
import { costoArticolo } from '@/lib/inox/archivio'
import type { ArticoloInox } from '@/types/inox'

export const euro = (n: number | null, cifre = 2) =>
  n === null ? '—' : n.toLocaleString('it-IT', { minimumFractionDigits: cifre, maximumFractionDigits: cifre })

export const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '')

export function Miniatura({ url, alt }: { url: string | null; alt: string }) {
  if (!url) return <div className="size-12 shrink-0 rounded border bg-gray-50" />
  return (
    <a href={url} target="_blank" rel="noreferrer" className="shrink-0" title="Apri l'immagine">
      <img src={url} alt={alt} loading="lazy" className="size-12 rounded border bg-white object-contain" />
    </a>
  )
}

/** Prezzo ESP letto, data e stato; dice da dove viene il costo usato nei prezzi */
export function PrezzoEsp({ a, unita }: { a: ArticoloInox; unita: string }) {
  const costo = costoArticolo(a)
  return (
    <div className="text-sm leading-tight">
      {a.codice_esp && (
        <div className="flex items-center gap-1 text-muted-foreground">
          ESP: {a.prezzo_esp === null ? 'prezzo non letto' : `${euro(a.prezzo_esp)} €${a.um_esp ? ` / ${a.um_esp}` : ''}`}
          {a.prezzo_at && <span>· {data(a.prezzo_at)}</span>}
          {a.prezzo_errore && <span className="flex items-center gap-0.5 text-amber-700"><AlertTriangle className="size-3.5" />non aggiornato</span>}
        </div>
      )}
      <div className="font-medium">
        {costo === null ? <span className="text-muted-foreground">nessun prezzo</span> : `${euro(costo, 3)} ${unita}`}
        {a.costo_manuale !== null && a.codice_esp && <span className="ml-1 text-xs font-normal text-amber-700">(scritto a mano)</span>}
      </div>
    </div>
  )
}

/** Riga di altro fornitore: prezzo di acquisto del Magazzino, modificabile qui (si salva nel Magazzino) */
export function PrezzoMagazzino({ a, unita, onRiga }: { a: ArticoloInox; unita: string; onRiga: (a: ArticoloInox) => void }) {
  const costo = costoArticolo(a)
  if (a.fuori_catalogo) return <p className="flex items-center gap-1 text-sm text-amber-700"><AlertTriangle className="size-3.5" />{a.codice} non è più nel Magazzino</p>
  return (
    <div className="space-y-1 text-sm leading-tight">
      <CampoNumero etichetta={`Magazzino €${a.um_catalogo ? ` / ${a.um_catalogo}` : ''}`} passo="0.01" nonNegativo vuotoNull valore={a.prezzo_catalogo}
        onConferma={async n => {
          const r = await prezzoCatalogoInox(a.id, n)
          if ('errore' in r) toast.error(r.errore); else onRiga(r.articolo)
        }} />
      <div className="font-medium">
        {costo === null ? <span className="text-muted-foreground">nessun prezzo</span> : `${euro(costo, 3)} ${unita}`}
        {a.costo_manuale !== null && <span className="ml-1 text-xs font-normal text-amber-700">(scritto a mano)</span>}
      </div>
    </div>
  )
}

export function StatoCodice({ a, onConferma, onScarta }: { a: ArticoloInox; onConferma: () => void; onScarta: () => void }) {
  if (a.fornitore_id) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{a.fornitore_nome ?? 'Fornitore'} · <span className="font-mono">{a.codice}</span></span>
        <button type="button" className="h-11 rounded-md px-2 text-sm text-muted-foreground hover:bg-gray-100" onClick={onScarta}>Togli codice</button>
      </div>
    )
  }
  if (!a.codice_esp) return <span className="text-sm text-muted-foreground">nessun codice ESP</span>
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-sm">{a.codice_esp}</span>
      {a.stato_codice === 'confermato'
        ? <Check className="size-4 text-green-600" aria-label="Codice confermato" />
        : (
          <>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">da confermare</span>
            <button type="button" className="h-11 rounded-md border px-3 text-sm hover:bg-green-50" onClick={onConferma}>Conferma</button>
          </>
        )}
      <button type="button" className="h-11 rounded-md px-2 text-sm text-muted-foreground hover:bg-gray-100" onClick={onScarta}>Togli codice</button>
    </div>
  )
}
