'use client'

// Archivio inox (Rilievi e progettazione -> Impostazioni): profili, accessori, vetri.
// Ogni progetto nuovo copia questi prezzi; i progetti fatti cambiano solo con «Aggiorna prezzi dall'archivio».
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import {
  eliminaArticoloInox, getArchivioInox, modificaArticoloInox, salvaImpostazioniInox,
} from '@/actions/inox-archivio'
import type { ImpostazioniInox } from '@/lib/inox/archivio'
import type { ArticoloInox, TipoArticoloInox } from '@/types/inox'
import TabellaProfili from './TabellaProfili'
import TabellaAccessori from './TabellaAccessori'
import TabellaVetri from './TabellaVetri'
import AggiornaPrezziEsp from './AggiornaPrezziEsp'

export interface AzioniArchivio {
  riga: (a: ArticoloInox) => void
  aggiunto: (a: ArticoloInox) => void
  modifica: (id: string, campi: Parameters<typeof modificaArticoloInox>[1]) => Promise<void>
  elimina: (a: ArticoloInox) => Promise<void>
  /** avvisa: un messaggio se va male (pulsante della riga); l'aggiornamento di tutti conta gli errori da se' */
  aggiornaPrezzo: (id: string, avvisa?: boolean) => Promise<boolean>
  inAggiornamento: Set<string>
  impostazioni: (imp: ImpostazioniInox) => Promise<void>
  ricarica: () => Promise<void>
}

const SCHEDE: { id: TipoArticoloInox; nome: string }[] = [
  { id: 'profilo', nome: 'Profili' }, { id: 'accessorio', nome: 'Accessori' }, { id: 'vetro', nome: 'Vetri' },
]

export default function ArchivioInox() {
  const [dati, setDati] = useState<{ articoli: ArticoloInox[]; impostazioni: ImpostazioniInox } | null>(null)
  const [scheda, setScheda] = useState<TipoArticoloInox>('profilo')
  const [inAggiornamento, setInAggiornamento] = useState<Set<string>>(new Set())

  const ricarica = useCallback(async () => {
    const r = await getArchivioInox()
    if ('errore' in r) toast.error(r.errore)
    else setDati(r)
  }, [])
  useEffect(() => {
    let annullato = false
    getArchivioInox().then(r => {
      if (annullato) return
      if ('errore' in r) toast.error(r.errore)
      else setDati(r)
    })
    return () => { annullato = true }
  }, [])

  if (!dati) return <div className="flex justify-center p-8"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>

  const riga = (a: ArticoloInox) => setDati(d => d && { ...d, articoli: d.articoli.map(x => (x.id === a.id ? a : x)) })
  const azioni: AzioniArchivio = {
    riga,
    aggiunto: a => setDati(d => d && { ...d, articoli: [...d.articoli, a] }),
    modifica: async (id, campi) => {
      const r = await modificaArticoloInox(id, campi)
      if ('errore' in r) toast.error(r.errore); else riga(r.articolo)
    },
    elimina: async a => {
      if (!confirm(`Eliminare «${a.descrizione || a.codice_esp || 'articolo'}» dall'archivio? I progetti già fatti non cambiano.`)) return
      const r = await eliminaArticoloInox(a.id)
      if ('errore' in r) toast.error(r.errore)
      else setDati(d => d && { ...d, articoli: d.articoli.filter(x => x.id !== a.id) })
    },
    aggiornaPrezzo: async (id, avvisa = false) => {
      setInAggiornamento(s => new Set(s).add(id))
      try {
        // Route e non server action: le action passano una alla volta e bloccherebbero la pagina
        const res = await fetch(`/api/inox/archivio/${id}/prezzo`, { method: 'POST' })
        const r = (await res.json().catch(() => ({ errore: 'Prezzo non aggiornato' }))) as { articolo: ArticoloInox } | { errore: string }
        if ('errore' in r) { if (avvisa) toast.error(r.errore); return false }
        riga(r.articolo)
        if (avvisa && r.articolo.prezzo_errore) toast.error('ESP non risponde: resta il prezzo di prima')
        return !r.articolo.prezzo_errore
      } catch {
        if (avvisa) toast.error('Prezzo non aggiornato: controlla la connessione')
        return false
      } finally {
        setInAggiornamento(s => { const n = new Set(s); n.delete(id); return n })
      }
    },
    inAggiornamento,
    impostazioni: async imp => {
      setDati(d => d && { ...d, impostazioni: imp })
      const r = await salvaImpostazioniInox(imp)
      // Dopo un errore si rilegge dal server: con due modifiche rapide il valore "di prima" sarebbe vecchio
      if ('errore' in r) { toast.error(r.errore); await ricarica() }
    },
    ricarica,
  }
  const diTipo = (t: TipoArticoloInox) => dati.articoli.filter(a => a.tipo === t)

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-10">
      <p className="text-sm text-muted-foreground">
        Ogni progetto inox nuovo copia questi prezzi. I progetti già fatti restano com&apos;erano finché non premi
        «Aggiorna prezzi dall&apos;archivio» nel progetto. Prezzi ESP: quelli che paghi, presi così come sono.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
          {SCHEDE.map(s => (
            <button key={s.id} type="button" onClick={() => setScheda(s.id)}
              className={`h-11 rounded-md px-4 text-sm font-medium ${scheda === s.id ? 'bg-white shadow-sm' : 'text-gray-600'}`}>
              {s.nome} ({diTipo(s.id).length})
            </button>
          ))}
        </div>
        <AggiornaPrezziEsp articoli={dati.articoli} aggiornaPrezzo={azioni.aggiornaPrezzo} />
      </div>
      {scheda === 'profilo' && <TabellaProfili articoli={diTipo('profilo')} impostazioni={dati.impostazioni} azioni={azioni} />}
      {scheda === 'accessorio' && <TabellaAccessori articoli={diTipo('accessorio')} azioni={azioni} />}
      {scheda === 'vetro' && <TabellaVetri articoli={diTipo('vetro')} impostazioni={dati.impostazioni} azioni={azioni} />}
    </div>
  )
}
