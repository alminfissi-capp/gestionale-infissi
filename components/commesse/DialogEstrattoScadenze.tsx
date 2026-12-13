'use client'

// Filtri dell'estratto scadenze: periodo, tipologie, stato; poi stampa (PDF) o Excel.
import { useState } from 'react'
import { toast } from 'sonner'
import { FileSpreadsheet, Loader2, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  CATEGORIE_SCADENZA, ETICHETTA_CATEGORIA, ETICHETTA_STATO_FILTRO, filtriInUrl, nomeFileEstratto, type FiltriEstratto, type StatoFiltro,
} from '@/lib/estratto-scadenze'

export default function DialogEstrattoScadenze({ anno, onChiudi }: { anno: number; onChiudi: () => void }) {
  const [f, setF] = useState<FiltriEstratto>({
    dal: `${anno}-01-01`, al: `${anno}-12-31`, categorie: [...CATEGORIE_SCADENZA], stato: 'tutte', annullate: false, daProgrammare: false,
  })
  const cambia = (c: Partial<FiltriEstratto>) => setF(x => ({ ...x, ...c }))
  const periodoValido = /^\d{4}-\d{2}-\d{2}$/.test(f.dal) && /^\d{4}-\d{2}-\d{2}$/.test(f.al) && f.dal <= f.al
  const pronto = periodoValido && f.categorie.length > 0
  const query = filtriInUrl(f)
  const [preparando, setPreparando] = useState(false)

  // fetch e non un link: con molti allegati servono decine di secondi, serve vedere che lavora
  // (e non partire due volte); un errore diventa un messaggio, non un file HTML scaricato
  const esportaExcel = async () => {
    setPreparando(true)
    try {
      const res = await fetch(`/api/scadenze/estratto?${query}`)
      const tipo = res.headers.get('Content-Type') ?? ''
      if (!res.ok || !tipo.includes('spreadsheetml')) throw new Error()
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = `${nomeFileEstratto(f)}.xlsx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch {
      toast.error("Excel non creato: riprova, o restringi il periodo se le scadenze sono molte")
    } finally {
      setPreparando(false)
    }
  }

  return (
    <Dialog open onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="flex max-h-[100dvh] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle>Estratto scadenze</DialogTitle>
          <DialogDescription>Scadenze di tutti i blocchi con data nel periodo, con fatture collegate e allegati.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-sm">
              <span className="text-gray-600">Dal</span>
              <Input type="date" className="h-11 text-base" value={f.dal} onChange={e => cambia({ dal: e.target.value })} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-gray-600">Al</span>
              <Input type="date" className="h-11 text-base" value={f.al} onChange={e => cambia({ al: e.target.value })} />
            </label>
          </div>
          {!periodoValido && (
            <p className="text-sm text-rose-700">{!f.dal || !f.al ? 'Scrivi entrambe le date.' : 'La data «al» deve venire dopo «dal».'}</p>
          )}

          <fieldset className="space-y-1">
            <legend className="mb-1 text-sm text-gray-600">Tipologie</legend>
            {CATEGORIE_SCADENZA.map(c => (
              <label key={c} className="flex h-11 items-center gap-3">
                <input type="checkbox" className="size-5" checked={f.categorie.includes(c)}
                  onChange={e => cambia({ categorie: CATEGORIE_SCADENZA.filter(x => (x === c ? e.target.checked : f.categorie.includes(x))) })} />
                {ETICHETTA_CATEGORIA[c]}
              </label>
            ))}
            {f.categorie.length === 0 && <p className="text-sm text-rose-700">Scegli almeno una tipologia.</p>}
          </fieldset>

          <fieldset className="space-y-1">
            <legend className="mb-1 text-sm text-gray-600">Stato</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(ETICHETTA_STATO_FILTRO) as StatoFiltro[]).map(s => (
                <label key={s} className={`flex h-11 cursor-pointer items-center gap-2 rounded-md border px-3 ${f.stato === s ? 'border-gray-900 bg-gray-50' : ''}`}>
                  <input type="radio" name="stato-estratto" className="size-4" checked={f.stato === s} onChange={() => cambia({ stato: s })} />
                  {ETICHETTA_STATO_FILTRO[s]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1">
            <label className="flex h-11 items-center gap-3">
              <input type="checkbox" className="size-5" checked={f.annullate} onChange={e => cambia({ annullate: e.target.checked })} />
              Includi le annullate (restano fuori dai totali)
            </label>
            <label className="flex h-11 items-center gap-3">
              <input type="checkbox" className="size-5" checked={f.daProgrammare} onChange={e => cambia({ daProgrammare: e.target.checked })} />
              Includi le scadenze da programmare (senza data)
            </label>
          </div>
        </div>
        <DialogFooter className="flex-row gap-2 border-t px-4 py-3">
          <Button variant="outline" className="h-11 flex-1" disabled={!pronto || preparando} onClick={() => void esportaExcel()}>
            {preparando
              ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Preparo l&apos;Excel…</>
              : <><FileSpreadsheet className="mr-1.5 h-4 w-4" />Esporta Excel</>}
          </Button>
          <Button className="h-11 flex-1" disabled={!pronto} onClick={() => window.open(`/scadenze/estratto?${query}`, '_blank')}>
            <Printer className="mr-1.5 h-4 w-4" />Stampa PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
