// components/produzione/AttivitaCommessa.tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Ban, Check, Loader2, Pencil, Play, Plus, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { setStatoOrdine } from '@/actions/produzione'
import { usePdfOrdine } from './usePdfOrdine'
import DialogEvento, { type NuovoEvento } from '@/components/calendario/DialogEvento'
import { formattaDurata } from '@/lib/avanzamento'
import { statoGiorno } from '@/lib/calendario'
import { fineGiornata, secondiLavorativi } from '@/lib/cronometro'
import { aspettoDi, STATO_EVENTO_LABEL } from '@/types/calendario'
import type {
  Chiusura, EventoConContesto, OrariLavoro, StatoEvento, TipoAttivita,
} from '@/types/calendario'
import type { CommessaOpzione } from '@/types/produzione'
import type { AttivitaCommessa as StatoAttivita } from '@/hooks/useAttivitaCommessa'

/**
 * Le attività di una commessa sono le stesse righe del calendario della
 * Produzione: qui si vedono in elenco invece che sul Gantt, e si programmano
 * con lo stesso dialog. Quello che si inserisce di qua compare di là, e
 * viceversa.
 */

const giornoBreve = (data: string): string => {
  const [, m, g] = data.split('-')
  return `${g}/${m}`
}

/**
 * Tempo lavorato: quello gia' accumulato piu' la sessione aperta adesso, contata
 * con la stessa regola del database (solo ore di lavoro, mai oltre la chiusura
 * del giorno in cui e' partita): in pausa e dopo le 18 il numero si ferma.
 * `ora` arriva dal battito del componente, cosi' il numero sale da solo.
 */
const secondiLavorati = (
  evento: EventoConContesto,
  ora: number,
  orari: OrariLavoro | null,
  chiusure: Chiusura[]
): number => {
  if (!evento.avviato_at || !orari) return evento.secondi_lavorati
  const inizio = new Date(evento.avviato_at).getTime()
  const fine = Math.min(ora, fineGiornata(inizio, orari, chiusure))
  return evento.secondi_lavorati + secondiLavorativi(inizio, fine, orari, chiusure)
}

/** Ora di apertura del giorno dell'evento, per "Riparte alle 08:00". */
const aperturaDel = (data: string, orari: OrariLavoro | null, chiusure: Chiusura[]): string | null => {
  if (!orari) return null
  const stato = statoGiorno(data, orari, chiusure)
  return stato.aperto ? stato.apertura : null
}

const oreBrevi = (evento: EventoConContesto): string =>
  evento.tutto_il_giorno
    ? 'tutto il giorno'
    : `${evento.ora_inizio.slice(0, 5)}–${evento.ora_fine.slice(0, 5)}`

/** I quattro tasti di avanzamento, nell’ordine in cui stanno sulla riga. */
const AZIONI: { stato: StatoEvento; icona: typeof Play; titolo: string }[] = [
  { stato: 'in_corso',    icona: Play,   titolo: 'Avvia'      },
  { stato: 'programmato', icona: Square, titolo: 'Ferma'      },
  { stato: 'bloccato',    icona: Ban,    titolo: 'Bloccata'   },
  { stato: 'completato',  icona: Check,  titolo: 'Completata' },
]

export default function AttivitaCommessa({
  commessaId,
  numeroCommessa,
  clienteNome,
  attivita,
}: {
  commessaId: string
  numeroCommessa: string | null
  clienteNome: string
  /** Stato condiviso con l'anello di avanzamento (`useAttivitaCommessa`). */
  attivita: StatoAttivita
}) {
  const { eventi, tipi, aspetti, orari, chiusure, caricamento, salvando, cambiaStato, ricarica } = attivita
  const [inModifica, setInModifica] = useState<EventoConContesto | null>(null)
  const [nuovo, setNuovo] = useState<NuovoEvento | null>(null)
  const router = useRouter()
  const pdfOrdine = usePdfOrdine()
  // Evento collegato a un ordine appena segnato completato: si chiede se l'ordine e' arrivato.
  const [arrivoDaConfermare, setArrivoDaConfermare] = useState<EventoConContesto | null>(null)

  const premiStato = async (evento: EventoConContesto, stato: StatoEvento) => {
    const eraCompletato = evento.stato === 'completato'
    await cambiaStato(evento, stato)
    if (stato === 'completato' && !eraCompletato && evento.ordine_id) setArrivoDaConfermare(evento)
  }

  const confermaArrivo = async () => {
    const evento = arrivoDaConfermare
    setArrivoDaConfermare(null)
    if (!evento?.ordine_id) return
    try {
      await setStatoOrdine(evento.ordine_id, 'arrivato')
      toast.success('Ordine segnato come arrivato')
      router.refresh()
    } catch {
      toast.error('Non sono riuscito a cambiare lo stato dell’ordine: riprova dall’elenco ordini')
    }
  }

  // Un solo battito per tutta la lista, e solo mentre un cronometro corre.
  const [ora, setOra] = useState(() => Date.now())
  const qualcunoInCorso = eventi.some((e) => e.avviato_at !== null)
  useEffect(() => {
    if (!qualcunoInCorso) return
    const battito = setInterval(() => setOra(Date.now()), 1000)
    return () => clearInterval(battito)
  }, [qualcunoInCorso])

  const tipiProduzione = tipi.filter((t) => t.ambito === 'produzione' && !t.sistema)

  const commessaOpzione: CommessaOpzione[] = [{
    id: commessaId,
    numero_commessa: numeroCommessa ?? '',
    cliente_nome: clienteNome,
  }]

  const apriNuova = () => {
    setNuovo({
      data: new Date().toISOString().slice(0, 10),
      ora_inizio: '08:00',
      ora_fine: '17:30',
      tipo: tipiProduzione[0]?.chiave ?? 'lavorazione',
      commessa_id: commessaId,
      cliente_nome: clienteNome,
    })
  }

  const chiudiDialog = () => {
    setInModifica(null)
    setNuovo(null)
    void ricarica()
  }

  /** Un tipo creato altrove non deve sparire dal selettore quando si modifica. */
  const tipiPerDialog = (evento: EventoConContesto | null): TipoAttivita[] => {
    if (!evento) return tipiProduzione
    if (tipiProduzione.some((t) => t.chiave === evento.tipo)) return tipiProduzione
    const suo = tipi.find((t) => t.chiave === evento.tipo)
    return suo ? [suo, ...tipiProduzione] : tipiProduzione
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Attività</h2>
        <Button size="sm" className="gap-2" onClick={apriNuova}>
          <Plus className="h-4 w-4" /> Nuova attività
        </Button>
      </div>

      {caricamento ? (
        <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Caricamento…
        </p>
      ) : eventi.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-gray-500 dark:text-gray-400">
          Nessuna attività programmata per questa commessa.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {eventi.map((evento) => {
            const aspetto = aspettoDi(aspetti, evento.tipo)
            const chiusa = evento.stato === 'completato'
            const soloLettura = evento.scadenza_id !== null
            return (
              <li
                key={evento.id}
                className="flex items-center gap-2 rounded-md px-2.5 py-2 shadow-sm"
                style={{
                  backgroundColor: aspetto.sfondo,
                  color: aspetto.testo,
                  opacity: chiusa || evento.stato === 'bloccato' ? 0.62 : 1,
                }}
              >
                <div
                  className={`flex min-w-0 flex-1 items-baseline gap-2 ${evento.ordine_id ? 'cursor-pointer' : ''}`}
                  {...(evento.ordine_id
                    ? {
                        role: 'button',
                        tabIndex: 0,
                        title: 'Apri il PDF dell’ordine',
                        onClick: () => pdfOrdine.apri(evento.ordine_id!),
                        onKeyDown: (e: React.KeyboardEvent) => {
                          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void pdfOrdine.apri(evento.ordine_id!) }
                        },
                      }
                    : {})}
                >
                  <span className="shrink-0 font-mono text-[11px] opacity-80">
                    {giornoBreve(evento.data)} · {oreBrevi(evento)}
                  </span>
                  <span className={`truncate text-sm font-semibold ${chiusa ? 'line-through' : ''}`}>
                    {aspetto.label}
                  </span>
                  {evento.note && (
                    <span className="truncate text-xs opacity-80">· {evento.note}</span>
                  )}
                  {evento.stato !== 'programmato' && (
                    <span className="shrink-0 rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] font-medium">
                      {STATO_EVENTO_LABEL[evento.stato]}
                    </span>
                  )}
                  {evento.avvio_automatico && aperturaDel(evento.data, orari, chiusure) && (
                    <span className="shrink-0 rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] font-medium">
                      Riparte alle {aperturaDel(evento.data, orari, chiusure)}
                    </span>
                  )}
                </div>

                {(evento.avviato_at !== null || evento.secondi_lavorati > 0) && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded bg-black/15 px-1.5 py-0.5 font-mono text-[11px]">
                    {evento.avviato_at !== null && (
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                    )}
                    {formattaDurata(secondiLavorati(evento, ora, orari, chiusure))}
                  </span>
                )}

                <div className="flex shrink-0 items-center gap-0.5">
                  {AZIONI.map(({ stato, icona: Icona, titolo }) => {
                    const attiva = evento.stato === stato
                    return (
                      <button
                        key={stato}
                        type="button"
                        title={titolo}
                        aria-label={titolo}
                        aria-pressed={attiva}
                        disabled={salvando === evento.id}
                        onClick={() => premiStato(evento, stato)}
                        className={`rounded p-1.5 transition-colors hover:bg-black/15 disabled:opacity-50 ${
                          attiva ? 'bg-black/20 ring-1 ring-current' : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <Icona className="h-4 w-4" />
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    title={soloLettura ? 'Nasce da una scadenza: si modifica da lì' : 'Modifica'}
                    aria-label="Modifica attività"
                    disabled={soloLettura}
                    onClick={() => setInModifica(evento)}
                    className="ml-1 rounded p-1.5 opacity-70 transition-colors hover:bg-black/15 hover:opacity-100 disabled:opacity-30"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {pdfOrdine.visualizzatore}

      <AlertDialog open={arrivoDaConfermare !== null} onOpenChange={(o) => { if (!o) setArrivoDaConfermare(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>L’ordine è arrivato?</AlertDialogTitle>
            <AlertDialogDescription>
              {arrivoDaConfermare?.fornitore_nome
                ? `Segno come arrivato l’ordine di ${arrivoDaConfermare.fornitore_nome}.`
                : 'Segno come arrivato l’ordine collegato a questa attività.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <AlertDialogAction onClick={confermaArrivo}>Sì, è arrivato</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {(inModifica || nuovo) && (
        <DialogEvento
          evento={inModifica}
          nuovo={nuovo}
          tipi={tipiPerDialog(inModifica)}
          commesse={commessaOpzione}
          onClose={chiudiDialog}
        />
      )}
    </section>
  )
}
