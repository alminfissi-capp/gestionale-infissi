'use client'

// Vetri dell'archivio (a mano o articoli del Magazzino di un fornitore), guarnizione indicativa e taglio barre.
import { useState } from 'react'
import { toast } from 'sonner'
import { Link2, Loader2, Plus, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import CampoNumero from '@/components/inox/editor/CampoNumero'
import { aggiungiArticoloInox, collegaCodiceInox, confermaCodiceInox } from '@/actions/inox-archivio'
import { costoArticolo, type ImpostazioniInox } from '@/lib/inox/archivio'
import type { ArticoloInox } from '@/types/inox'
import type { AzioniArchivio } from './ArchivioInox'
import CercaArticolo from './CercaArticolo'
import { PrezzoMagazzino, StatoCodice } from './comune'

export default function TabellaVetri({ articoli, impostazioni, azioni }: {
  articoli: ArticoloInox[]
  impostazioni: ImpostazioniInox
  azioni: AzioniArchivio
}) {
  const [aggiungendo, setAggiungendo] = useState(false)
  // 'nuovo' = scegli per aggiungere; un vetro = scegli per collegare quello
  const [cerca, setCerca] = useState<'nuovo' | ArticoloInox | null>(null)
  const imp = (fn: (x: ImpostazioniInox) => void) => { const x = structuredClone(impostazioni); fn(x); void azioni.impostazioni(x) }
  const nomi = articoli.map(a => a.descrizione.trim())
  const doppio = (n: string) => n !== '' && nomi.filter(x => x === n).length > 1

  const aggiungi = async () => {
    setAggiungendo(true)
    let nome = 'Nuovo vetro', i = 2
    while (nomi.includes(nome)) nome = `Nuovo vetro ${i++}`
    const r = await aggiungiArticoloInox({ tipo: 'vetro', descrizione: nome })
    setAggiungendo(false)
    if ('errore' in r) toast.error(r.errore)
    else azioni.aggiunto(r.articolo)
  }
  const scarta = async (a: ArticoloInox) => {
    if (!confirm(`Togliere il collegamento a ${a.codice_esp ?? a.codice}? Resta il €/m² scritto a mano, se c'è.`)) return
    const r = await confermaCodiceInox(a.id, false)
    if ('errore' in r) toast.error(r.errore)
    else azioni.riga(r.articolo)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Sono i tipi di vetro tra cui scegli nella Fase 1 dell&apos;editor.</p>
      <div className="divide-y rounded-lg border bg-white">
        {[...articoli].sort((x, y) => x.ordine - y.ordine).map(a => (
          <div key={a.id} className="grid gap-2 p-3 sm:grid-cols-[1fr_8rem_9rem_8rem_auto] sm:items-end">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Tipo</span>
              <Input key={`d-${a.descrizione}`} className="h-11 text-base" defaultValue={a.descrizione}
                onBlur={e => { if (e.target.value.trim() && e.target.value !== a.descrizione) void azioni.modifica(a.id, { descrizione: e.target.value }) }} />
              {doppio(a.descrizione.trim()) && <span className="text-xs text-amber-700">Nome ripetuto: vale solo l&apos;ultimo</span>}
              {costoArticolo(a) === null && <span className="block text-xs text-amber-700">Senza prezzo: nelle vetrine resta il €/m² che c&apos;è</span>}
            </label>
            <CampoNumero etichetta="Spessore mm" passo="0.01" nonNegativo vuotoNull valore={a.spessore} onConferma={n => void azioni.modifica(a.id, { spessore: n })} />
            <CampoNumero etichetta="€/m²" passo="0.01" nonNegativo vuotoNull valore={a.costo_manuale} onConferma={n => void azioni.modifica(a.id, { costo_manuale: n })} />
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Codice</span>
              {a.codice_esp || a.fornitore_id
                ? <span className="block h-11 truncate pt-3 font-mono" title={a.codice ?? ''}>{a.codice_esp ?? a.codice}</span>
                : <Input key={`c-${a.codice}`} className="h-11 text-base" defaultValue={a.codice ?? ''}
                    onBlur={e => { if (e.target.value !== (a.codice ?? '')) void azioni.modifica(a.id, { codice: e.target.value }) }} />}
            </label>
            <div className="flex gap-1">
              <Button variant="ghost" className="h-11" onClick={() => setCerca(a)}><Link2 className="mr-1 size-4" />{a.codice_esp || a.fornitore_id ? 'Cambia' : 'Collega'}</Button>
              <Button variant="ghost" size="icon" className="size-11" aria-label="Elimina vetro" onClick={() => void azioni.elimina(a)}><Trash2 className="size-4" /></Button>
            </div>
            {(a.codice_esp || a.fornitore_id) && (
              <div className="grid gap-2 sm:col-span-5 sm:grid-cols-[1fr_15rem]">
                <StatoCodice a={a} onConferma={() => {}} onScarta={() => void scarta(a)} />
                {a.fornitore_id && <PrezzoMagazzino a={a} unita="€/m²" onRiga={azioni.riga} />}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" onClick={() => setCerca('nuovo')}><Search className="mr-1 size-4" />Aggiungi / collega</Button>
        <Button variant="ghost" className="h-11" disabled={aggiungendo} onClick={() => void aggiungi()}>
          {aggiungendo ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Plus className="mr-1 size-4" />}Vetro a mano
        </Button>
      </div>
      <CercaArticolo aperto={cerca !== null} soloMq key={cerca === null ? 'chiuso' : cerca === 'nuovo' ? 'nuovo' : cerca.id}
        titolo={cerca === 'nuovo' ? 'Aggiungi un vetro' : `Collega «${(cerca as ArticoloInox | null)?.descrizione ?? ''}» a un codice`}
        onChiudi={() => setCerca(null)}
        onScegli={async r => {
          if (cerca === 'nuovo' && nomi.includes(r.descrizione.trim())) { toast.error(`C'è già un vetro chiamato «${r.descrizione}»`); return }
          const esito = cerca === 'nuovo'
            ? await aggiungiArticoloInox({ tipo: 'vetro', codiceEsp: r.codice })
            : await collegaCodiceInox((cerca as ArticoloInox).id, r.codice)
          if ('errore' in esito) { toast.error(esito.errore); return }
          if (cerca === 'nuovo') azioni.aggiunto(esito.articolo); else azioni.riga(esito.articolo)
          setCerca(null)
          if (esito.articolo.codice_esp) void azioni.aggiornaPrezzo(esito.articolo.id, true)
        }} />

      <section className="space-y-2 rounded-lg border bg-white p-4">
        <h3 className="font-semibold">Guarnizione</h3>
        <div className="max-w-48">
          <CampoNumero etichetta="Costo indicativo €/m" passo="0.01" nonNegativo valore={impostazioni.gasket} onConferma={n => imp(x => { x.gasket = n ?? 0 })} />
        </div>
      </section>

      <details className="rounded-lg border bg-white p-4">
        <summary className="cursor-pointer font-semibold">Taglio barre</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <CampoNumero etichetta="Barra (mm)" nonNegativo valore={impostazioni.cut.bar} onConferma={n => imp(x => { x.cut.bar = n ?? 6000 })} />
          <CampoNumero etichetta="Lama (mm)" passo="0.5" nonNegativo valore={impostazioni.cut.kerf} onConferma={n => imp(x => { x.cut.kerf = n ?? 0 })} />
          <CampoNumero etichetta="Intestatura (mm)" nonNegativo valore={impostazioni.cut.trim} onConferma={n => imp(x => { x.cut.trim = n ?? 0 })} />
          <CampoNumero etichetta="Sfrido minimo utile (mm)" nonNegativo valore={impostazioni.cut.rem} onConferma={n => imp(x => { x.cut.rem = n ?? 0 })} />
        </div>
        <label className="mt-3 flex items-center gap-3">
          <input type="checkbox" className="size-5" checked={impostazioni.cut.full == 1} onChange={e => imp(x => { x.cut.full = e.target.checked ? 1 : 0 })} />
          Conta le barre intere (altrimenti solo i metri usati)
        </label>
      </details>
    </div>
  )
}
