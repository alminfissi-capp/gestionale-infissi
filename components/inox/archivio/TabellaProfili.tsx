'use client'

// Profili dell'archivio, in due elenchi (inox e ferro): un tubo del motore per finitura, con codice ESP proposto/confermato e prezzo a barra.
import { useState } from 'react'
import { toast } from 'sonner'
import { Link2, Loader2, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import CampoNumero from '@/components/inox/editor/CampoNumero'
import SceltaTubo from '@/components/inox/SceltaTubo'
import { aggiungiArticoloInox, collegaCodiceInox, confermaCodiceInox, proponiCodiciEsp } from '@/actions/inox-archivio'
import { aggiornaInParallelo } from '@/lib/inox/coda-prezzi'
import { InoxEngine as E, type Finitura } from '@/lib/inox/motore'
import { etichettaTubo, FINITURE, finitureDi, materialeDi, misureDi, nomeFinitura, type Materiale } from '@/lib/inox/finiture'
import type { ImpostazioniInox } from '@/lib/inox/archivio'
import type { ArticoloInox } from '@/types/inox'
import { Miniatura, PrezzoEsp, PrezzoMagazzino, StatoCodice } from './comune'
import CercaArticolo from './CercaArticolo'
import type { AzioniArchivio } from './ArchivioInox'

const ordineTubo = (a: ArticoloInox) => {
  const c = a.tubo ? E.CAT[a.tubo] : undefined
  return c ? [c.sh === 'Q' ? 0 : 1, c.A, c.B, c.s, FINITURE.indexOf(a.finitura ?? 'sat')] : [9, 0, 0, 0, 0]
}
const confronta = (x: ArticoloInox, y: ArticoloInox) => {
  const a = ordineTubo(x), b = ordineTubo(y)
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

export default function TabellaProfili({ articoli, impostazioni, azioni }: {
  articoli: ArticoloInox[]
  impostazioni: ImpostazioniInox
  azioni: AzioniArchivio
}) {
  const [soloDaConfermare, setSoloDaConfermare] = useState(false)
  const [materiale, setMateriale] = useState<Materiale>('inox')
  const [nuovo, setNuovo] = useState<{ k: string; f: Finitura }>({ k: '40x40x2', f: 'sat' })
  articoli = articoli.filter(a => materialeDi(a.finitura ?? 'sat') === materiale)
  const cambiaMateriale = (m: Materiale) => { setMateriale(m); setSoloDaConfermare(false); setNuovo({ k: '40x40x2', f: finitureDi(m)[0] }) }
  const [occupato, setOccupato] = useState<string | null>(null)
  const [collega, setCollega] = useState<ArticoloInox | null>(null)
  const proposti = articoli.filter(a => a.stato_codice === 'proposto')
  const visibili = [...(soloDaConfermare ? proposti : articoli)].sort(confronta)

  const esegui = async (chiave: string, fn: () => Promise<void>) => {
    setOccupato(chiave)
    try { await fn() } finally { setOccupato(null) }
  }
  const proponi = () => esegui('proponi', async () => {
    const r = await proponiCodiciEsp(materiale)
    if ('errore' in r) { toast.error(r.errore); return }
    toast.success(r.aggiunte ? `${r.aggiunte} codici proposti: controllali e confermali` : 'Nessun tubo nuovo trovato nel catalogo ESP')
    if (r.aggiunte) { await azioni.ricarica(); setSoloDaConfermare(true) }
  })
  const confermaTutti = () => esegui('tutti', async () => {
    if (!confirm(`Confermare tutti i ${proposti.length} codici proposti? Controlla prima che descrizione e misura corrispondano. I costi scritti a mano di questi tubi lasceranno il posto al prezzo ESP.`)) return
    const esito = await aggiornaInParallelo(proposti.map(a => a.id), 5, async id => {
      const r = await confermaCodiceInox(id, true)
      if ('errore' in r) return false
      azioni.riga(r.articolo)
      return true
    }, () => false)
    if (esito.errori) toast.error(`${esito.errori} codici non confermati`)
    else toast.success('Codici confermati: premi «Aggiorna prezzi da ESP» per leggere i prezzi')
  })
  const aggiungi = () => esegui('aggiungi', async () => {
    const r = await aggiungiArticoloInox({ tipo: 'profilo', tubo: nuovo.k, finitura: nuovo.f })
    if ('errore' in r) toast.error(r.errore)
    else azioni.aggiunto(r.articolo)
  })
  const conferma = (a: ArticoloInox, si: boolean) => esegui(a.id, async () => {
    if (!si && !confirm(`Togliere il codice ${a.codice_esp ?? a.codice}? Il tubo tornerà a peso × €/kg.`)) return
    if (si && a.costo_manuale !== null && !confirm(`Il costo scritto a mano (${a.costo_manuale} €/m) lascerà il posto al prezzo ESP. Confermare?`)) return
    const r = await confermaCodiceInox(a.id, si)
    if ('errore' in r) { toast.error(r.errore); return }
    azioni.riga(r.articolo)
    if (si) void azioni.aggiornaPrezzo(a.id, true)
  })

  return (
    <div className="space-y-4">
      <div className="grid max-w-sm grid-cols-2 gap-2">
        {(['inox', 'ferro'] as const).map(m => (
          <button key={m} type="button" onClick={() => cambiaMateriale(m)}
            className={`h-11 rounded-lg border text-base font-medium ${materiale === m ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
            {m === 'inox' ? 'Acciaio inox' : 'Ferro'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" className="h-11" disabled={occupato !== null} onClick={() => void proponi()}>
          {occupato === 'proponi' ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Sparkles className="mr-1 size-4" />}Proponi codici da ESP
        </Button>
        {proposti.length > 0 && (
          <>
            <label className="flex h-11 items-center gap-2 rounded-md border px-3 text-sm">
              <input type="checkbox" className="size-5" checked={soloDaConfermare} onChange={e => setSoloDaConfermare(e.target.checked)} />
              Solo da confermare ({proposti.length})
            </label>
            <Button variant="ghost" className="h-11" disabled={occupato !== null} onClick={() => void confermaTutti()}>Conferma tutti</Button>
          </>
        )}
      </div>

      {visibili.length === 0 && (
        <p className="rounded-lg border bg-white p-6 text-center text-sm text-muted-foreground">
          Nessun profilo in archivio. Premi «Proponi codici da ESP» oppure aggiungi un tubo qui sotto: i tubi senza prezzo costano peso × €/kg.
        </p>
      )}
      <div className="divide-y rounded-lg border bg-white">
        {visibili.map(a => (
          <div key={a.id} className="grid gap-3 p-3 lg:grid-cols-[11rem_1fr_15rem_auto] lg:items-center">
            <div>
              <div className="font-semibold">{etichettaTubo(a.tubo!, a.finitura!)}</div>
              <div className="text-sm text-muted-foreground">{nomeFinitura(a.finitura!)}</div>
            </div>
            <div className="flex min-w-0 gap-3">
              <Miniatura url={a.immagine_url} alt={a.codice_esp ?? a.descrizione} />
              <div className="min-w-0 space-y-1">
                <StatoCodice a={a} onConferma={() => void conferma(a, true)} onScarta={() => void conferma(a, false)} />
                <p className="truncate text-sm text-muted-foreground" title={a.descrizione}>{a.descrizione}</p>
              </div>
            </div>
            <div className="space-y-1">
              {a.fornitore_id ? <PrezzoMagazzino a={a} unita="€/m" onRiga={azioni.riga} /> : <PrezzoEsp a={a} unita="€/m" />}
              <CampoNumero passo="0.001" nonNegativo vuotoNull placeholder="€/m a mano" valore={a.costo_manuale}
                onConferma={n => void azioni.modifica(a.id, { costo_manuale: n })} />
            </div>
            <div className="flex flex-wrap gap-1">
              {a.codice_esp && (
                <Button variant="outline" className="h-11" disabled={azioni.inAggiornamento.has(a.id)} onClick={() => void azioni.aggiornaPrezzo(a.id, true)}>
                  {azioni.inAggiornamento.has(a.id) ? <Loader2 className="mr-1 size-4 animate-spin" /> : <RefreshCw className="mr-1 size-4" />}Prezzo
                </Button>
              )}
              <Button variant="ghost" className="h-11" onClick={() => setCollega(a)}><Link2 className="mr-1 size-4" />{a.codice_esp || a.fornitore_id ? 'Cambia' : 'Collega'}</Button>
              <Button variant="ghost" size="icon" className="size-11" aria-label="Elimina profilo" onClick={() => void azioni.elimina(a)}><Trash2 className="size-4" /></Button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SceltaTubo valore={nuovo.k} misure={misureDi(materiale)} onCambia={k => setNuovo(t => ({ ...t, k }))} aria-label="Tubo" />
        <select className="h-11 rounded-md border bg-background px-2 text-base" value={nuovo.f} aria-label="Finitura"
          onChange={e => setNuovo(t => ({ ...t, f: e.target.value as Finitura }))}>
          {finitureDi(materiale).map(f => <option key={f} value={f}>{nomeFinitura(f)}</option>)}
        </select>
        <Button variant="outline" className="h-11" disabled={occupato !== null} onClick={() => void aggiungi()}><Plus className="mr-1 size-4" />Aggiungi profilo</Button>
      </div>

      <section className="space-y-2 rounded-lg border bg-white p-4">
        <h3 className="font-semibold">Tubi senza prezzo: peso × €/kg</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {finitureDi(materiale).map(f => (
            <CampoNumero key={f} etichetta={`€/kg ${nomeFinitura(f)}`} passo="0.01" nonNegativo valore={impostazioni.kg[f] ?? 0}
              onConferma={n => void azioni.impostazioni({ ...impostazioni, kg: { ...impostazioni.kg, [f]: n ?? 0 } })} />
          ))}
        </div>
      </section>

      <CercaArticolo aperto={collega !== null} soloBarraOMetro titolo={collega ? `Codice per ${E.util.kname(collega.tubo!)} ${E.util.finName(collega.finitura!)}` : ''}
        testoIniziale={collega?.tubo ? collega.tubo.toUpperCase().replace('.', ',') : ''}
        key={collega?.id ?? 'chiuso'} onChiudi={() => setCollega(null)}
        onScegli={async r => {
          const r2 = await collegaCodiceInox(collega!.id, r.codice)
          if ('errore' in r2) { toast.error(r2.errore); return }
          azioni.riga(r2.articolo)
          setCollega(null)
          if (r2.articolo.codice_esp) void azioni.aggiornaPrezzo(r2.articolo.id, true)
        }} />
    </div>
  )
}
