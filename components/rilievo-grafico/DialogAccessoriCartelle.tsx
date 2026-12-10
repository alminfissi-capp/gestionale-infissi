'use client'

// "Aggiungi accessorio" della voce disegnata con serie accese: gli accessori delle cartelle di
// quelle serie (dal dispositivo, anche senza rete). Il catalogo intero resta raggiungibile.
import { useState } from 'react'
import { Folder, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { GruppoAccessori, VoceCartella } from '@/types/rilievo-serie'

export default function DialogAccessoriCartelle({ aperto, onChiudi, gruppi, onAggiungi, onCatalogo, catalogoDisponibile }: {
  aperto: boolean
  onChiudi: () => void
  /** Gruppi gia' filtrati per serie e testo (vedi accessoriPerSerie) */
  gruppi: (testo: string) => GruppoAccessori[]
  onAggiungi: (v: VoceCartella) => void
  onCatalogo: () => void
  /** Il catalogo intero serve la rete */
  catalogoDisponibile: boolean
}) {
  const [testo, setTesto] = useState('')
  const elenco = gruppi(testo)
  return (
    <Dialog open={aperto} onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Aggiungi accessorio</DialogTitle>
          <DialogDescription>Accessori delle cartelle generiche e di quelle delle serie scelte. Tocca per aggiungere: toccando di nuovo la quantità sale.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="min-h-11 pl-9" placeholder="Cerca codice o descrizione" value={testo} onChange={e => setTesto(e.target.value)} />
        </div>
        <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
          {elenco.length === 0 && <p className="text-sm text-muted-foreground">{testo.trim() ? 'Nessun accessorio trovato nelle cartelle.' : 'Le cartelle delle serie scelte sono vuote.'}</p>}
          {elenco.map(g => (
            <div key={g.serieFpId ?? 'generici'} className="space-y-2">
              <p className="text-sm font-semibold">{g.nomeSerie}</p>
              {g.cartelle.map(c => (
                <div key={c.id} className="space-y-1">
                  <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><Folder className="size-3.5 text-amber-600" />{c.nome}</p>
                  {c.voci.length === 0 && <p className="pl-5 text-xs text-muted-foreground">Vuota</p>}
                  {c.voci.map(v => (
                    <button key={v.id} type="button" className="flex min-h-12 w-full items-center gap-2 rounded-md border px-3 text-left hover:bg-accent active:bg-accent"
                      onClick={() => onAggiungi(v)}>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm">{v.descrizione || v.codice}</span><span className="block text-xs text-muted-foreground">{v.codice}</span></span>
                      <Plus className="size-4 text-primary" />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" className="min-h-11" disabled={!catalogoDisponibile} onClick={onCatalogo}>
            Cerca in tutto il catalogo{catalogoDisponibile ? '' : ' (serve la rete)'}
          </Button>
          <Button className="min-h-11" onClick={onChiudi}>Fatto</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
