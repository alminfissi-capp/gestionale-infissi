'use client'

// Impostazioni rilievo > Serie e accessori: serie di FP PRO usate nel rilievo e, per ognuna,
// cartelle di accessori presi dal catalogo. Nell'editor della voce disegnata filtrano la
// scelta degli accessori; il sistema non aggiunge niente da solo.
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Folder, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DialogAccessorioFp from '@/components/rilievo-fp/DialogAccessorioFp'
import { useSerieAccessori } from '@/hooks/useSerieAccessori'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { elencoSerieFp } from '@/actions/rilievo-grafico'
import { getSerieAccessoriFp, type SerieAccessoriFp } from '@/actions/rilievo-fp'
import {
  aggiungiVoceCartella, attivaSerie, creaCartella, disattivaSerie, eliminaCartella, rinominaCartella,
  spostaCartella, spostaSerie, togliVoceCartella,
} from '@/actions/rilievo-serie'
import { serieDaMostrare } from '@/lib/rilievo-serie'
import type { NomiSerie } from '@/types/rilievo-serie'

type Esito = { errore: string } | object

export default function SerieAccessoriImpostazioni() {
  const { isOnline } = useOnlineStatus()
  const { elenco, ricarica } = useSerieAccessori()
  const [tutteSerie, setTutteSerie] = useState<{ fpId: number; nome: string; descrizione: string | null }[] | null>(null)
  // 'generici' = cartelle senza serie, valgono per tutte le serie
  const [serieSel, setSerieSel] = useState<number | 'generici' | null>(null)
  const [cartellaSel, setCartellaSel] = useState<string | null>(null)
  const [sceltaSerie, setSceltaSerie] = useState(false)
  const [cercaSerie, setCercaSerie] = useState('')
  const [nuovaCartella, setNuovaCartella] = useState('')
  const [serieAccessori, setSerieAccessori] = useState<SerieAccessoriFp[] | null>(null)
  const [catalogoAperto, setCatalogoAperto] = useState(false)
  const [occupato, setOccupato] = useState(false)

  useEffect(() => {
    let vivo = true
    void elencoSerieFp().then(r => {
      if (!vivo) return
      if ('errore' in r) toast.error(r.errore)
      else setTutteSerie(r)
    }).catch(() => vivo && toast.error('Catalogo non raggiungibile: serve la rete'))
    return () => { vivo = false }
  }, [])

  const nomi: NomiSerie = useMemo(() => new Map((tutteSerie ?? []).map(s => [s.fpId, { nome: s.nome, descrizione: s.descrizione }])), [tutteSerie])
  const attive = elenco ? serieDaMostrare(elenco, [], nomi) : []
  const serieCartelle = serieSel === 'generici' ? null : serieSel
  const cartelle = serieSel === null ? [] : (elenco?.cartelle ?? []).filter(c => c.serieFpId === serieCartelle).sort((a, b) => a.ordine - b.ordine)
  const cartella = cartelle.find(c => c.id === cartellaSel) ?? null
  const voci = [...(cartella?.voci ?? [])].sort((a, b) => a.ordine - b.ordine)
  const titoloCartelle = serieSel === 'generici' ? 'Cartelle generiche (tutte le serie)' : `Cartelle di ${attive.find(s => s.fpId === serieSel)?.nome ?? ''}`

  /** Esegue un'azione, avvisa se fallisce e rilegge l'elenco. */
  const esegui = async (azione: () => Promise<Esito>, ok?: string) => {
    setOccupato(true)
    try {
      const r = await azione()
      if ('errore' in r) { toast.error((r as { errore: string }).errore); return false }
      await ricarica()
      if (ok) toast.success(ok)
      return true
    } finally {
      setOccupato(false)
    }
  }

  const apriCatalogo = async () => {
    if (!serieAccessori) {
      const r = await getSerieAccessoriFp()
      if ('errore' in r) { toast.error(r.errore); return }
      setSerieAccessori(r)
    }
    setCatalogoAperto(true)
  }

  if (!isOnline) {
    return <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">Serve la rete per modificare serie e cartelle.</p>
  }

  const daAttivare = (tutteSerie ?? []).filter(s => !elenco?.serie.some(a => a.serieFpId === s.fpId))
    .filter(s => !cercaSerie.trim() || `${s.nome} ${s.descrizione ?? ''}`.toLowerCase().includes(cercaSerie.trim().toLowerCase()))

  // Su schermo stretto una colonna alla volta: la piu' a destra tra quelle aperte.
  const colonna = cartella ? 3 : serieSel !== null ? 2 : 1
  const nascosta = (n: number) => (n === colonna ? '' : 'hidden md:block')

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {/* 1 · Serie attive */}
      <section className={`space-y-2 ${nascosta(1)}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Serie attive</h2>
          <Button size="sm" className="min-h-11 gap-1" onClick={() => { setCercaSerie(''); setSceltaSerie(true) }}><Plus className="size-4" />Attiva serie</Button>
        </div>
        <button type="button" className={`flex min-h-14 w-full items-center gap-2 rounded-lg border border-dashed px-3 text-left ${serieSel === 'generici' ? 'border-primary bg-primary/5' : ''}`}
          onClick={() => { setSerieSel('generici'); setCartellaSel(null) }}>
          <Folder className="size-4 shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1"><b className="block">Generici</b><span className="block text-xs text-muted-foreground">Kit e accessori per tutte le serie</span></span>
          <span className="text-xs text-muted-foreground">{(elenco?.cartelle ?? []).filter(c => c.serieFpId === null).length} cartelle</span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </button>
        {attive.length === 0 && <p className="text-sm text-muted-foreground">Nessuna serie attiva: nell&apos;editor non ci sarà niente da scegliere.</p>}
        {attive.map((s, i) => (
          <div key={s.fpId} className={`flex items-center gap-1 rounded-lg border ${s.fpId === serieSel ? 'border-primary bg-primary/5' : ''}`}>
            <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 text-left"
              onClick={() => { setSerieSel(s.fpId); setCartellaSel(null) }}>
              <span className="min-w-0 flex-1"><b className="block truncate">{s.nome}</b><span className="block truncate text-xs text-muted-foreground">{s.descrizione ?? ''}</span></span>
              <span className="text-xs text-muted-foreground">{(elenco?.cartelle ?? []).filter(c => c.serieFpId === s.fpId).length} cartelle</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>
            <Button variant="ghost" size="icon" className="size-11" aria-label="Su" disabled={occupato || i === 0} onClick={() => void esegui(() => spostaSerie(s.fpId, -1))}><ArrowUp className="size-4" /></Button>
            <Button variant="ghost" size="icon" className="size-11" aria-label="Giù" disabled={occupato || i === attive.length - 1} onClick={() => void esegui(() => spostaSerie(s.fpId, 1))}><ArrowDown className="size-4" /></Button>
            <Button variant="ghost" size="icon" className="size-11" aria-label={`Disattiva ${s.nome}`} disabled={occupato}
              onClick={() => {
                if (!confirm(`Disattivare la serie ${s.nome}? Le sue cartelle restano e tornano se la riattivi.`)) return
                void esegui(() => disattivaSerie(s.fpId)).then(ok => { if (ok && serieSel === s.fpId) { setSerieSel(null); setCartellaSel(null) } })
              }}><Trash2 className="size-4" /></Button>
          </div>
        ))}
      </section>

      {/* 2 · Cartelle della serie */}
      <section className={`space-y-2 ${nascosta(2)}`}>
        {serieSel === null ? <p className="text-sm text-muted-foreground md:pt-10">Tocca una serie per vedere le sue cartelle.</p> : (
          <>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="size-11 md:hidden" aria-label="Indietro" onClick={() => setSerieSel(null)}><ArrowLeft className="size-4" /></Button>
              <h2 className="font-semibold">{titoloCartelle}</h2>
            </div>
            <form className="flex gap-2" onSubmit={e => {
              e.preventDefault()
              void esegui(() => creaCartella(serieCartelle, nuovaCartella), 'Cartella creata').then(ok => ok && setNuovaCartella(''))
            }}>
              <Input className="min-h-11 flex-1" placeholder="Nuova cartella (es. Maniglie)" value={nuovaCartella} onChange={e => setNuovaCartella(e.target.value)} />
              <Button type="submit" className="min-h-11 gap-1" disabled={occupato || !nuovaCartella.trim()}><Plus className="size-4" />Crea</Button>
            </form>
            {cartelle.length === 0 && <p className="text-sm text-muted-foreground">Nessuna cartella.</p>}
            {cartelle.map((c, i) => (
              <div key={c.id} className={`flex items-center gap-1 rounded-lg border ${c.id === cartellaSel ? 'border-primary bg-primary/5' : ''}`}>
                <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 text-left" onClick={() => setCartellaSel(c.id)}>
                  <Folder className="size-4 shrink-0 text-amber-600" />
                  <b className="min-w-0 flex-1 truncate">{c.nome}</b>
                  <span className="text-xs text-muted-foreground">{c.voci.length}</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
                <Button variant="ghost" size="icon" className="size-11" aria-label="Rinomina" disabled={occupato}
                  onClick={() => {
                    const nome = prompt('Nuovo nome della cartella', c.nome)
                    if (nome !== null && nome.trim() && nome.trim() !== c.nome) void esegui(() => rinominaCartella(c.id, nome))
                  }}><Pencil className="size-4" /></Button>
                <Button variant="ghost" size="icon" className="size-11" aria-label="Su" disabled={occupato || i === 0} onClick={() => void esegui(() => spostaCartella(c.id, -1))}><ArrowUp className="size-4" /></Button>
                <Button variant="ghost" size="icon" className="size-11" aria-label="Giù" disabled={occupato || i === cartelle.length - 1} onClick={() => void esegui(() => spostaCartella(c.id, 1))}><ArrowDown className="size-4" /></Button>
                <Button variant="ghost" size="icon" className="size-11" aria-label={`Elimina ${c.nome}`} disabled={occupato}
                  onClick={() => {
                    if (!confirm(`Eliminare la cartella "${c.nome}" con i suoi ${c.voci.length} accessori?`)) return
                    void esegui(() => eliminaCartella(c.id), 'Cartella eliminata').then(ok => { if (ok && cartellaSel === c.id) setCartellaSel(null) })
                  }}><Trash2 className="size-4" /></Button>
              </div>
            ))}
          </>
        )}
      </section>

      {/* 3 · Accessori della cartella */}
      <section className={`space-y-2 ${nascosta(3)}`}>
        {!cartella ? <p className="text-sm text-muted-foreground md:pt-10">{serieSel === null ? '' : 'Tocca una cartella per vedere i suoi accessori.'}</p> : (
          <>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="size-11 md:hidden" aria-label="Indietro" onClick={() => setCartellaSel(null)}><ArrowLeft className="size-4" /></Button>
              <h2 className="min-w-0 flex-1 truncate font-semibold">{cartella.nome}</h2>
            </div>
            <Button className="min-h-11 w-full gap-1" variant="outline" disabled={occupato} onClick={() => void apriCatalogo()}><Plus className="size-4" />Aggiungi accessorio</Button>
            {voci.length === 0 && <p className="text-sm text-muted-foreground">Cartella vuota.</p>}
            {voci.map(v => (
              <div key={v.id} className="flex min-h-12 items-center gap-2 rounded-lg border px-3">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm">{v.descrizione || v.codice}</span><span className="block text-xs text-muted-foreground">{v.codice}{v.serieAccessorio ? ` · ${v.serieAccessorio}` : ''}</span></span>
                <Button variant="ghost" size="icon" className="size-11" aria-label={`Togli ${v.codice}`} disabled={occupato}
                  onClick={() => void esegui(() => togliVoceCartella(v.id))}><Trash2 className="size-4" /></Button>
              </div>
            ))}
          </>
        )}
      </section>

      <Dialog open={sceltaSerie} onOpenChange={setSceltaSerie}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Attiva serie</DialogTitle>
            <DialogDescription>Le serie attive compaiono nell&apos;editor della voce disegnata.</DialogDescription>
          </DialogHeader>
          <Input className="min-h-11" placeholder="Cerca serie" value={cercaSerie} onChange={e => setCercaSerie(e.target.value)} />
          <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
            {!tutteSerie && <p className="text-sm text-muted-foreground">Caricamento…</p>}
            {tutteSerie && daAttivare.length === 0 && <p className="text-sm text-muted-foreground">Nessuna serie da attivare.</p>}
            {daAttivare.map(s => (
              <button key={s.fpId} type="button" disabled={occupato} className="block min-h-12 w-full rounded-md border px-3 py-2 text-left hover:bg-accent"
                onClick={() => void esegui(() => attivaSerie(s.fpId), `${s.nome} attivata`)}>
                <b>{s.nome}</b> <span className="text-sm text-muted-foreground">{s.descrizione ?? ''}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {catalogoAperto && serieAccessori && cartella && (
        <DialogAccessorioFp aperto serie={serieAccessori} onChiudi={() => setCatalogoAperto(false)}
          onAggiungi={a => void esegui(() => aggiungiVoceCartella(cartella.id, a), `Aggiunto ${a.codice}`)} />
      )}
    </div>
  )
}
