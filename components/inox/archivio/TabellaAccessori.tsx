'use client'

// Accessori dell'archivio: dal catalogo ESP (prezzo al pezzo aggiornabile) o scritti a mano.
import { useState } from 'react'
import { toast } from 'sonner'
import { Link2, Loader2, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import CampoNumero from '@/components/inox/editor/CampoNumero'
import { aggiungiArticoloInox, collegaCodiceInox, confermaCodiceInox } from '@/actions/inox-archivio'
import type { ModoAccessorio } from '@/lib/inox/motore'
import type { ArticoloInox } from '@/types/inox'
import { Miniatura, PrezzoEsp, PrezzoMagazzino, StatoCodice } from './comune'
import { MODI_ACCESSORIO } from './modi'
import CercaArticolo from './CercaArticolo'
import type { AzioniArchivio } from './ArchivioInox'

export default function TabellaAccessori({ articoli, azioni }: { articoli: ArticoloInox[]; azioni: AzioniArchivio }) {
  // 'nuovo' = cerca per aggiungere; un articolo = cerca per collegare quello
  const [cerca, setCerca] = useState<'nuovo' | ArticoloInox | null>(null)
  const [aggiungendo, setAggiungendo] = useState(false)

  const aMano = async () => {
    setAggiungendo(true)
    const r = await aggiungiArticoloInox({ tipo: 'accessorio', descrizione: 'Nuovo accessorio' })
    setAggiungendo(false)
    if ('errore' in r) toast.error(r.errore)
    else azioni.aggiunto(r.articolo)
  }
  const scarta = async (a: ArticoloInox) => {
    if (!confirm(`Togliere il collegamento a ${a.codice_esp ?? a.codice}? Resta il costo scritto a mano, se c'è.`)) return
    const r = await confermaCodiceInox(a.id, false)
    if ('errore' in r) toast.error(r.errore)
    else azioni.riga(r.articolo)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" onClick={() => setCerca('nuovo')}><Search className="mr-1 size-4" />Aggiungi / collega</Button>
        <Button variant="ghost" className="h-11" disabled={aggiungendo} onClick={() => void aMano()}>
          {aggiungendo ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Plus className="mr-1 size-4" />}Riga a mano
        </Button>
      </div>
      {articoli.length === 0 && <p className="rounded-lg border bg-white p-6 text-center text-sm text-muted-foreground">Nessun accessorio in archivio.</p>}
      <div className="divide-y rounded-lg border bg-white">
        {[...articoli].sort((x, y) => x.ordine - y.ordine).map(a => (
          <div key={a.id} className="grid gap-3 p-3 lg:grid-cols-[1fr_15rem_auto] lg:items-start">
            <div className="flex min-w-0 gap-3">
              <Miniatura url={a.immagine_url} alt={a.codice_esp ?? a.descrizione} />
              <div className="min-w-0 flex-1 space-y-2">
                {a.codice_esp || a.fornitore_id
                  ? <StatoCodice a={a} onConferma={() => {}} onScarta={() => void scarta(a)} />
                  : <Input key={`c-${a.codice}`} className="h-11 max-w-48 text-base" placeholder="Codice" defaultValue={a.codice ?? ''}
                      onBlur={e => { if (e.target.value !== (a.codice ?? '')) void azioni.modifica(a.id, { codice: e.target.value }) }} />}
                <Input key={`d-${a.descrizione}`} className="h-11 text-base" placeholder="Descrizione" defaultValue={a.descrizione}
                  onBlur={e => { if (e.target.value !== a.descrizione) void azioni.modifica(a.id, { descrizione: e.target.value }) }} />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">Di partenza:</span>
                  <div className="w-20"><CampoNumero nonNegativo valore={a.q ?? 1} onConferma={n => void azioni.modifica(a.id, { q: n ?? 0 })} /></div>
                  <select className="h-11 rounded-md border bg-background px-2 text-base" value={a.m ?? 'v'} aria-label="Per"
                    onChange={e => void azioni.modifica(a.id, { m: e.target.value as ModoAccessorio })}>
                    {Object.entries(MODI_ACCESSORIO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div className="space-y-1">
              {a.fornitore_id ? <PrezzoMagazzino a={a} unita="€ cad." onRiga={azioni.riga} /> : <PrezzoEsp a={a} unita="€ cad." />}
              <CampoNumero passo="0.01" nonNegativo vuotoNull placeholder="€ cad. a mano" valore={a.costo_manuale}
                onConferma={n => void azioni.modifica(a.id, { costo_manuale: n })} />
            </div>
            <div className="flex flex-wrap gap-1">
              {a.codice_esp && (
                <Button variant="outline" className="h-11" disabled={azioni.inAggiornamento.has(a.id)} onClick={() => void azioni.aggiornaPrezzo(a.id, true)}>
                  {azioni.inAggiornamento.has(a.id) ? <Loader2 className="mr-1 size-4 animate-spin" /> : <RefreshCw className="mr-1 size-4" />}Prezzo
                </Button>
              )}
              <Button variant="ghost" className="h-11" onClick={() => setCerca(a)}><Link2 className="mr-1 size-4" />{a.codice_esp || a.fornitore_id ? 'Cambia' : 'Collega'}</Button>
              <Button variant="ghost" size="icon" className="size-11" aria-label="Elimina accessorio" onClick={() => void azioni.elimina(a)}><Trash2 className="size-4" /></Button>
            </div>
          </div>
        ))}
      </div>
      <CercaArticolo aperto={cerca !== null} key={cerca === null ? 'chiuso' : cerca === 'nuovo' ? 'nuovo' : cerca.id}
        titolo={cerca === 'nuovo' ? 'Aggiungi un accessorio' : 'Collega a un codice'}
        testoIniziale={cerca && cerca !== 'nuovo' ? (cerca.codice ?? '') : ''}
        onChiudi={() => setCerca(null)}
        onScegli={async r => {
          const esito = cerca === 'nuovo'
            ? await aggiungiArticoloInox({ tipo: 'accessorio', codiceEsp: r.codice })
            : await collegaCodiceInox((cerca as ArticoloInox).id, r.codice)
          if ('errore' in esito) { toast.error(esito.errore); return }
          if (cerca === 'nuovo') azioni.aggiunto(esito.articolo); else azioni.riga(esito.articolo)
          setCerca(null)
          if (esito.articolo.codice_esp) void azioni.aggiornaPrezzo(esito.articolo.id, true)
        }} />
    </div>
  )
}
