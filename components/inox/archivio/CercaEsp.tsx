'use client'

// Ricerca nel catalogo ESP (tutti i reparti) per codice o descrizione; scegliendo una riga la si collega.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import Paginazione from '@/components/ui/paginazione'
import { cercaCatalogoEspInox, type RigaCatalogoEsp } from '@/actions/inox-archivio'
import { Miniatura } from './comune'

export default function CercaEsp({ aperto, titolo, testoIniziale = '', onChiudi, onScegli }: {
  aperto: boolean
  titolo: string
  testoIniziale?: string
  onChiudi: () => void
  onScegli: (r: RigaCatalogoEsp) => void | Promise<void>
}) {
  const [testo, setTesto] = useState(testoIniziale)
  const [pagina, setPagina] = useState(1)
  const [esito, setEsito] = useState<{ righe: RigaCatalogoEsp[]; totale: number; per: string } | null>(null)
  const [scegliendo, setScegliendo] = useState<string | null>(null)
  const chiave = `${testo.trim()}|${pagina}`
  const cercando = aperto && testo.trim() !== '' && esito?.per !== chiave

  useEffect(() => {
    if (!aperto || !testo.trim()) return
    let annullato = false
    const t = setTimeout(() => {
      cercaCatalogoEspInox(testo, pagina).then(r => {
        if (annullato) return
        if ('errore' in r) toast.error(r.errore)
        else setEsito({ ...r, per: `${testo.trim()}|${pagina}` })
      })
    }, 300)
    return () => { annullato = true; clearTimeout(t) }
  }, [aperto, testo, pagina])

  const scegli = async (r: RigaCatalogoEsp) => {
    setScegliendo(r.codice)
    try { await onScegli(r) } finally { setScegliendo(null) }
  }
  const righe = testo.trim() ? esito?.righe ?? [] : []

  return (
    <Dialog open={aperto} onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="flex max-h-[100dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle>{titolo}</DialogTitle>
          <DialogDescription>Catalogo ESP di Edilsider, tutti i reparti: cerca per codice o descrizione.</DialogDescription>
        </DialogHeader>
        <div className="border-b px-4 py-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <Input autoFocus className="h-11 pl-9 text-base" placeholder="Es. ACP 5007 oppure cerniera inox" value={testo}
              onChange={e => { setTesto(e.target.value); setPagina(1) }} />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          {cercando && <div className="flex justify-center p-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
          {!cercando && testo.trim() && righe.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Nessun articolo trovato.</p>}
          {!cercando && righe.map(r => (
            <button key={r.codice} type="button" disabled={scegliendo !== null}
              className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-gray-50 disabled:opacity-60"
              onClick={() => void scegli(r)}>
              <Miniatura url={r.immagine_url} alt={r.codice} />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-sm">{r.codice}</span>
                <span className="block text-sm text-muted-foreground">{r.descrizione}{r.um ? ` · ${r.um}` : ''}</span>
              </span>
              {scegliendo === r.codice && <Loader2 className="size-4 animate-spin" />}
            </button>
          ))}
        </div>
        {!cercando && (esito?.totale ?? 0) > 0 && testo.trim() && (
          <div className="border-t px-4 py-2"><Paginazione pagina={pagina} totale={esito!.totale} onPagina={setPagina} voci="articoli" /></div>
        )}
      </DialogContent>
    </Dialog>
  )
}
