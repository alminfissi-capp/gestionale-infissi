'use client'

// Scelta di un articolo per l'archivio inox: prima il fornitore, poi il codice.
// Edilsider = catalogo ESP (prezzo dal lettore); altri fornitori = loro articoli del Magazzino (prezzo dal Magazzino),
// con «Nuovo codice» per crearne uno. Spec 2026-12-13-inox-altri-fornitori.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import Paginazione from '@/components/ui/paginazione'
import CampoNumero from '@/components/inox/editor/CampoNumero'
import { cercaCatalogoInox, fornitoriInox, nuovoCodiceFornitore, type RigaCatalogoEsp } from '@/actions/inox-archivio'
import { UNITA_NUOVO_CODICE, validaNuovoCodice, type UnitaNuovoCodice } from '@/lib/inox/esp'
import { Miniatura, euro } from './comune'

const NOMI_UNITA: Record<UnitaNuovoCodice, string> = { PZ: 'al pezzo', BR: 'a barra', ML: 'al metro', MQ: 'al m²' }

export default function CercaArticolo({ aperto, titolo, testoIniziale = '', soloBarraOMetro = false, soloMq = false, onChiudi, onScegli }: {
  aperto: boolean
  titolo: string
  testoIniziale?: string
  /** Profili: solo articoli a barra o a metro */
  soloBarraOMetro?: boolean
  /** Vetri: solo articoli a m² */
  soloMq?: boolean
  onChiudi: () => void
  onScegli: (r: RigaCatalogoEsp) => void | Promise<void>
}) {
  const [fornitori, setFornitori] = useState<{ id: string; nome: string }[] | null>(null)
  const [edilsider, setEdilsider] = useState<string | null>(null)
  const [fornitore, setFornitore] = useState('')
  const [testo, setTesto] = useState(testoIniziale)
  const [pagina, setPagina] = useState(1)
  const [esito, setEsito] = useState<{ righe: RigaCatalogoEsp[]; totale: number; per: string } | null>(null)
  const [scegliendo, setScegliendo] = useState<string | null>(null)
  const [nuovo, setNuovo] = useState<{ codice: string; descrizione: string; um: UnitaNuovoCodice; lunghezza: number | null; prezzo: number | null } | null>(null)
  const unita = soloMq ? (['MQ'] as UnitaNuovoCodice[]) : soloBarraOMetro ? (['BR', 'ML'] as UnitaNuovoCodice[]) : [...UNITA_NUOVO_CODICE]
  const eEdilsider = fornitore !== '' && fornitore === edilsider
  const chiave = `${fornitore}|${testo.trim()}|${pagina}`
  const serveTesto = eEdilsider && !testo.trim()
  const cercando = aperto && fornitore !== '' && !serveTesto && esito?.per !== chiave

  useEffect(() => {
    if (!aperto || fornitori) return
    fornitoriInox().then(r => {
      if ('errore' in r) { toast.error(r.errore); return }
      setFornitori(r.fornitori); setEdilsider(r.edilsider); setFornitore(r.edilsider ?? r.fornitori[0]?.id ?? '')
    })
  }, [aperto, fornitori])

  useEffect(() => {
    if (!aperto || !fornitore || serveTesto) return
    let annullato = false
    const per = `${fornitore}|${testo.trim()}|${pagina}`
    const t = setTimeout(() => {
      cercaCatalogoInox(fornitore, testo, pagina).then(r => {
        if (annullato) return
        if ('errore' in r) toast.error(r.errore)
        else setEsito({ ...r, per })
      })
    }, 300)
    return () => { annullato = true; clearTimeout(t) }
  }, [aperto, fornitore, testo, pagina, serveTesto])

  const scegli = async (r: RigaCatalogoEsp) => {
    setScegliendo(r.codice)
    try { await onScegli(r) } finally { setScegliendo(null) }
  }
  const crea = async () => {
    if (!nuovo) return
    const dati = { fornitoreId: fornitore, codice: nuovo.codice, descrizione: nuovo.descrizione, um: nuovo.um, lunghezzaBarraMm: nuovo.lunghezza, prezzo: nuovo.prezzo }
    const sbagliato = validaNuovoCodice(dati)
    if (sbagliato) { toast.error(sbagliato); return }
    setScegliendo('nuovo')
    const r = await nuovoCodiceFornitore(dati)
    if ('errore' in r) { setScegliendo(null); toast.error(r.errore); return }
    setNuovo(null)
    try { await onScegli(r.riga) } finally { setScegliendo(null) }
  }
  const righe = serveTesto ? [] : esito?.righe ?? []

  return (
    <Dialog open={aperto} onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="flex max-h-[100dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle>{titolo}</DialogTitle>
          <DialogDescription>
            {eEdilsider ? 'Catalogo ESP di Edilsider: cerca per codice o descrizione; il prezzo arriva dal PC dell’ufficio.'
              : 'Articoli del Magazzino di questo fornitore; il prezzo è quello di acquisto del Magazzino.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 border-b px-4 py-3">
          <select className="h-11 w-full rounded-md border bg-background px-2 text-base" aria-label="Fornitore" value={fornitore} disabled={!fornitori}
            onChange={e => { setFornitore(e.target.value); setPagina(1); setNuovo(null) }}>
            {!fornitori && <option value="">Carico i fornitori...</option>}
            {fornitori?.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
              <Input autoFocus className="h-11 pl-9 text-base" placeholder={eEdilsider ? 'Es. ACP 5007 oppure cerniera inox' : 'Cerca codice o descrizione'} value={testo}
                onChange={e => { setTesto(e.target.value); setPagina(1) }} />
            </div>
            {fornitore && !eEdilsider && (
              <Button variant="outline" className="h-11" onClick={() => setNuovo(n => n ? null : { codice: testo.trim(), descrizione: '', um: unita[0], lunghezza: null, prezzo: null })}>
                <Plus className="mr-1 size-4" />Nuovo codice
              </Button>
            )}
          </div>
          {nuovo && (
            <div className="grid gap-2 rounded-md border bg-gray-50 p-3 sm:grid-cols-2">
              <Input className="h-11 text-base" placeholder="Codice" value={nuovo.codice} onChange={e => setNuovo({ ...nuovo, codice: e.target.value })} />
              <select className="h-11 rounded-md border bg-background px-2 text-base" aria-label="Unità" value={nuovo.um}
                onChange={e => setNuovo({ ...nuovo, um: e.target.value as UnitaNuovoCodice })}>
                {unita.map(u => <option key={u} value={u}>{NOMI_UNITA[u]}</option>)}
              </select>
              <Input className="h-11 text-base sm:col-span-2" placeholder="Descrizione" value={nuovo.descrizione} onChange={e => setNuovo({ ...nuovo, descrizione: e.target.value })} />
              {nuovo.um === 'BR' && <CampoNumero placeholder="Lunghezza barra mm" nonNegativo vuotoNull valore={nuovo.lunghezza} onConferma={n => setNuovo(x => x && { ...x, lunghezza: n })} />}
              <CampoNumero passo="0.01" placeholder={`Prezzo di acquisto € ${NOMI_UNITA[nuovo.um]}`} nonNegativo vuotoNull valore={nuovo.prezzo} onConferma={n => setNuovo(x => x && { ...x, prezzo: n })} />
              <Button className="h-11 sm:col-span-2" disabled={scegliendo !== null} onClick={() => void crea()}>
                {scegliendo === 'nuovo' && <Loader2 className="mr-1 size-4 animate-spin" />}Crea nel Magazzino e collega
              </Button>
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          {cercando && <div className="flex justify-center p-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
          {serveTesto && <p className="p-6 text-center text-sm text-muted-foreground">Scrivi un codice o una parola per cercare tra gli articoli Edilsider.</p>}
          {!cercando && !serveTesto && fornitore && righe.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">Nessun articolo trovato{eEdilsider ? '' : ': puoi crearlo con «Nuovo codice»'}.</p>
          )}
          {!cercando && righe.map(r => (
            <button key={r.codice} type="button" disabled={scegliendo !== null}
              className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-gray-50 disabled:opacity-60"
              onClick={() => void scegli(r)}>
              <Miniatura url={r.foto_url ?? r.immagine_url} alt={r.codice} />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-sm">{r.codice}</span>
                <span className="block text-sm text-muted-foreground">
                  {r.descrizione}{r.um ? ` · ${r.um}` : ''}{!eEdilsider && r.prezzo_acquisto !== null ? ` · ${euro(r.prezzo_acquisto)} €` : ''}
                </span>
              </span>
              {scegliendo === r.codice && <Loader2 className="size-4 animate-spin" />}
            </button>
          ))}
        </div>
        {!cercando && !serveTesto && (esito?.totale ?? 0) > 0 && (
          <div className="border-t px-4 py-2"><Paginazione pagina={pagina} totale={esito!.totale} onPagina={setPagina} voci="articoli" /></div>
        )}
      </DialogContent>
    </Dialog>
  )
}
