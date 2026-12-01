'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FileText, Loader2, Upload, X } from 'lucide-react'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { ComboboxField } from '@/components/ui/combobox-field'
import {
  createAnticipo, updateAnticipo, getAccontiPerCommesse, getCommessePerFattura, setDistintaAnticipo,
} from '@/actions/banche'
import { estraiTestoPdf } from '@/lib/pdfText'
import {
  leggiDistinta, riferimentoFattura, lineaPerConto, type Distinta, type FatturaDistinta,
} from '@/lib/distinta-anticipo'
import { caricaDistinta } from '@/lib/distinta-upload'
import VisualizzatoreDistinta from './VisualizzatoreDistinta'
import { formatEuro, parseImporto } from '@/lib/pricing'
import type {
  AnticipoFattura, LineaCredito, OpzioneCommessa, AccontoSelezionabile,
} from '@/types/commessa'
import { Checkbox } from '@/components/ui/checkbox'

// Le date arrivano come 'YYYY-MM-DD' dal server: si formattano all'italiana solo per
// mostrarle, senza `new Date(...)`, che su una data senza ora sposta il giorno col fuso.
function formatData(iso: string): string {
  const [a, m, g] = iso.split('-')
  return `${g}/${m}/${a}`
}

interface Props {
  open: boolean
  onOpenChange: (v: boolean) => void
  linee: LineaCredito[]
  commesse: OpzioneCommessa[]
  anticipo: AnticipoFattura | null // null = nuovo
  /** Riferimenti degli anticipi gia' inseriti, per avvisare di una fattura anticipata due volte. */
  riferimentiEsistenti?: string[]
}

// Due modi di inserire un anticipo: legato a commesse registrate (il rientro si ricava
// dagli acconti trattenuti) o libero, per una fattura che non nasce da una commessa
// (il rientro si scrive a mano).
type Modo = 'commesse' | 'libero'

export default function DialogAnticipo({
  open, onOpenChange, linee, commesse, anticipo, riferimentiEsistenti = [],
}: Props) {
  const router = useRouter()
  const [modo, setModo] = useState<Modo>(
    anticipo && anticipo.commesse_ids.length === 0 ? 'libero' : 'commesse',
  )
  const [rientratoLibero, setRientratoLibero] = useState(
    anticipo && anticipo.rientrato_libero > 0 ? String(anticipo.rientrato_libero) : '',
  )
  const [lineaId, setLineaId] = useState(anticipo?.linea_id ?? linee[0]?.id ?? '')
  const [commesseIds, setCommesseIds] = useState<string[]>(anticipo?.commesse_ids ?? [])
  const [descrizione, setDescrizione] = useState(anticipo?.descrizione ?? '')
  const [importo, setImporto] = useState(anticipo ? String(anticipo.importo) : '')
  const [erogazione, setErogazione] = useState(anticipo?.data_erogazione ?? '')
  const [scadenza, setScadenza] = useState(anticipo?.data_scadenza ?? '')
  const [saving, setSaving] = useState(false)
  // Gli acconti che la banca ha trattenuto per rientrare: scelta manuale, perché
  // non sempre la banca li trattiene.
  const [accontiIds, setAccontiIds] = useState<string[]>(anticipo?.acconti_ids ?? [])
  const [acconti, setAcconti] = useState<AccontoSelezionabile[]>([])
  const [caricandoAcconti, setCaricandoAcconti] = useState(false)
  // Distinta della banca: il file si allega al salvataggio. Su un anticipo gia'
  // salvato si allega soltanto, senza toccare i campi (la scadenza puo' essere
  // stata prorogata a mano).
  const [distinta, setDistinta] = useState<File | null>(null)
  const [leggendo, setLeggendo] = useState(false)
  const [scelte, setScelte] = useState<{ distinta: Distinta; fatture: FatturaDistinta[] } | null>(null)
  const [vediDistinta, setVediDistinta] = useState(false)

  // Si ricaricano quando cambiano le commesse collegate: gli acconti da cui scegliere
  // sono quelli incassati su quelle commesse.
  useEffect(() => {
    if (commesseIds.length === 0) {
      setAcconti([])
      return
    }
    let annullato = false
    setCaricandoAcconti(true)
    getAccontiPerCommesse(commesseIds)
      .then((elenco) => {
        if (annullato) return
        setAcconti(elenco)
        // Se una commessa viene tolta, i suoi acconti non sono più scegliibili:
        // vanno anche deselezionati, altrimenti resterebbero scalati di nascosto.
        const presenti = new Set(elenco.map((a) => a.id))
        setAccontiIds((cur) => cur.filter((id) => presenti.has(id)))
      })
      .catch(() => {
        if (!annullato) toast.error('Errore nel caricamento degli acconti')
      })
      .finally(() => {
        if (!annullato) setCaricandoAcconti(false)
      })
    return () => { annullato = true }
  }, [commesseIds])

  const libero = modo === 'libero'
  const scalato = libero
    ? parseImporto(rientratoLibero)
    : acconti
      .filter((a) => accontiIds.includes(a.id))
      .reduce((s, a) => s + a.importo, 0)
  const daRestituire = Math.max(0, parseImporto(importo) - scalato)

  // Una fattura può coprire più commesse: si sommano i loro residui, così si vede
  // subito quanto il cliente deve ancora rispetto a quanto si deve alla banca.
  const selezionate = commesseIds.flatMap((id) => commesse.find((c) => c.id === id) ?? [])
  const residuoTotale = selezionate.reduce((s, c) => s + c.residuo, 0)
  const disponibili = commesse.filter((c) => !commesseIds.includes(c.id))

  const aggiungiCommessa = (id: string) => {
    if (!id || commesseIds.includes(id)) return
    setCommesseIds((cur) => [...cur, id])
  }

  const applicaFattura = async (d: Distinta, f: FatturaDistinta) => {
    setScelte(null)
    const linea = lineaPerConto(linee, d.contoAddebito)
    if (linea) setLineaId(linea.id)
    setDescrizione(riferimentoFattura(f))
    setImporto(f.importoAnticipato.toFixed(2).replace('.', ','))
    if (d.dataOperazione) setErogazione(d.dataOperazione)
    setScadenza(f.scadenza)
    try {
      const ids = await getCommessePerFattura(f.numero, f.anno)
      const note = ids.filter((id) => commesse.some((c) => c.id === id))
      if (note.length > 0) {
        setModo('commesse')
        setCommesseIds(note)
      }
    } catch {
      // Le commesse si scelgono a mano come sempre: non e' un errore da mostrare.
    }
  }

  const scegliDistinta = async (file: File | undefined) => {
    if (!file) return
    if (anticipo) {
      setDistinta(file)
      toast.success('Distinta pronta: viene allegata al salvataggio')
      return
    }
    setLeggendo(true)
    const url = URL.createObjectURL(file)
    try {
      const letta = leggiDistinta(await estraiTestoPdf(url))
      if (!letta) {
        toast.error('Non sembra una distinta di anticipo fatture')
        return
      }
      setDistinta(file)
      if (letta.fatture.length === 1) await applicaFattura(letta, letta.fatture[0])
      else setScelte({ distinta: letta, fatture: letta.fatture })
    } catch {
      toast.error('Impossibile leggere il PDF')
    } finally {
      URL.revokeObjectURL(url)
      setLeggendo(false)
    }
  }

  const chiudiVisualizzatore = useCallback(() => setVediDistinta(false), [])

  const giaAnticipata =
    !anticipo && descrizione.trim() !== '' && riferimentiEsistenti.includes(descrizione.trim())

  const handleSalva = async () => {
    if (!lineaId) { toast.error('Scegli la linea di credito'); return }
    const valore = parseImporto(importo)
    if (valore <= 0) { toast.error("Inserisci l'importo anticipato"); return }
    if (libero && !descrizione.trim()) {
      toast.error('Scrivi a chi si riferisce l’anticipo (cliente o fattura)')
      return
    }
    const rientro = libero ? parseImporto(rientratoLibero) : 0
    if (rientro < 0 || rientro > valore) {
      toast.error('Il rientrato non può superare l’importo anticipato')
      return
    }
    setSaving(true)
    try {
      // In modo libero commesse e acconti non si salvano: anche se erano stati scelti
      // prima di cambiare modo, resterebbero legami nascosti.
      const input = {
        linea_id: lineaId,
        commesse_ids: libero ? [] : commesseIds,
        acconti_ids: libero ? [] : accontiIds,
        descrizione,
        importo: valore,
        rientrato_libero: rientro,
        data_erogazione: erogazione || null,
        data_scadenza: scadenza || null,
      }
      const id = anticipo ? anticipo.id : (await createAnticipo(input)).id
      if (anticipo) await updateAnticipo(anticipo.id, input)
      if (distinta) {
        try {
          await setDistintaAnticipo(id, await caricaDistinta(distinta, id))
        } catch {
          toast.error('Anticipo salvato, ma la distinta non è stata allegata: riprova dal dialog')
          onOpenChange(false)
          router.refresh()
          return
        }
      }
      toast.success(anticipo ? 'Anticipo aggiornato' : 'Anticipo aggiunto')
      onOpenChange(false)
      router.refresh()
    } catch {
      toast.error('Errore nel salvataggio')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{anticipo ? 'Modifica anticipo' : 'Nuovo anticipo fattura'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {/* Distinta della banca: su un anticipo nuovo riempie i campi */}
          <div className="relative flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2">
            <input
              id="carica-distinta-anticipo"
              type="file"
              accept="application/pdf"
              className="sr-only"
              disabled={leggendo}
              onChange={(e) => { void scegliDistinta(e.target.files?.[0]); e.target.value = '' }}
            />
            <Button asChild type="button" size="sm" variant="outline" disabled={leggendo}>
              <label htmlFor="carica-distinta-anticipo" className="cursor-pointer gap-2">
                {leggendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {anticipo?.distinta_path || distinta ? 'Sostituisci distinta' : 'Carica distinta PDF'}
              </label>
            </Button>
            {anticipo?.distinta_path && !distinta && (
              <Button type="button" size="sm" variant="ghost" className="gap-2" onClick={() => setVediDistinta(true)}>
                <FileText className="h-4 w-4" /> Vedi distinta
              </Button>
            )}
            <span className="min-w-0 flex-1 truncate text-xs text-gray-500">
              {distinta
                ? `${distinta.name} · si allega al salvataggio`
                : anticipo
                  ? anticipo.distinta_path ? 'Distinta allegata' : 'Nessuna distinta allegata'
                  : 'Compila i campi dalla distinta della banca'}
            </span>
          </div>

          {scelte && (
            <div className="space-y-1 rounded-md border bg-gray-50/60 p-2">
              <p className="text-xs text-gray-600">
                La distinta ha {scelte.fatture.length} fatture: un anticipo per ciascuna. Quale inserisci ora?
              </p>
              {scelte.fatture.map((f) => (
                <button
                  key={`${f.numero}-${f.anno}`}
                  type="button"
                  onClick={() => void applicaFattura(scelte.distinta, f)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-white"
                >
                  <span className="flex-1 min-w-0 truncate">{riferimentoFattura(f)} · {f.cliente}</span>
                  <span className="shrink-0 font-medium">{formatEuro(f.importoAnticipato)}</span>
                </button>
              ))}
            </div>
          )}

          {giaAnticipata && (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
              Questa fattura risulta già anticipata
            </p>
          )}

          <div className="space-y-1.5">
            <Label>Linea di credito</Label>
            <Select value={lineaId} onValueChange={setLineaId}>
              <SelectTrigger><SelectValue placeholder="Scegli la linea" /></SelectTrigger>
              <SelectContent>
                {linee.map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Collegamento</Label>
            <div className="grid grid-cols-2 gap-1 rounded-md border p-1" role="radiogroup">
              {([
                ['commesse', 'A commesse'],
                ['libero', 'Libero'],
              ] as const).map(([valore, etichetta]) => (
                <button
                  key={valore}
                  type="button"
                  role="radio"
                  aria-checked={modo === valore}
                  onClick={() => setModo(valore)}
                  className={`rounded px-2 py-1.5 text-sm transition-colors ${
                    modo === valore
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {etichetta}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              {libero
                ? 'Per una fattura che non viene da una commessa registrata.'
                : 'Il cliente e gli acconti si prendono dalle commesse collegate.'}
            </p>
          </div>

          {libero && (
            <div className="space-y-1.5">
              <Label>Riferimento</Label>
              <Input
                value={descrizione}
                placeholder="Es. Mario Rossi · fattura 214/2026"
                onChange={(e) => setDescrizione(e.target.value)}
              />
            </div>
          )}

          {!libero && (
          <div className="space-y-1.5">
            <Label>Commesse</Label>
            {selezionate.length > 0 && (
              <ul className="space-y-1">
                {selezionate.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center gap-2 rounded border bg-gray-50/60 px-2 py-1.5 text-sm"
                  >
                    <span className="flex-1 min-w-0 truncate text-gray-700">{c.etichetta}</span>
                    <span className="shrink-0 text-xs text-gray-500">
                      deve {formatEuro(c.residuo)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-gray-300 hover:text-red-500"
                      title="Togli questa commessa"
                      aria-label={`Togli ${c.etichetta}`}
                      onClick={() => setCommesseIds((cur) => cur.filter((x) => x !== c.id))}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <ComboboxField
              key={commesseIds.length}
              options={disponibili.map((c) => ({ value: c.id, label: c.etichetta }))}
              value=""
              onChange={aggiungiCommessa}
              placeholder={selezionate.length > 0 ? 'Aggiungi un’altra commessa…' : 'Nessuna commessa collegata'}
              searchPlaceholder="Cerca per numero o cliente…"
            />
            {selezionate.length > 0 && (
              <p className="text-xs text-gray-500">
                {selezionate.length === 1
                  ? `Il cliente deve ancora saldare ${formatEuro(residuoTotale)}`
                  : `In tutto il cliente deve ancora saldare ${formatEuro(residuoTotale)} su ${selezionate.length} commesse`}
              </p>
            )}
          </div>
          )}

          <div className="space-y-1.5">
            <Label>Importo anticipato</Label>
            <Input
              type="text"
              inputMode="decimal"
              value={importo}
              placeholder="0,00"
              onChange={(e) => setImporto(e.target.value)}
              className="text-right"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Erogato il</Label>
              <Input type="date" value={erogazione} onChange={(e) => setErogazione(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Scadenza</Label>
              <Input type="date" value={scadenza} onChange={(e) => setScadenza(e.target.value)} />
            </div>
          </div>

          {!libero && (
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Input
                value={descrizione}
                placeholder="Es. fattura 214/2026"
                onChange={(e) => setDescrizione(e.target.value)}
              />
            </div>
          )}

          {/* Rientri dell'anticipo libero: non ci sono acconti, si scrive l'importo */}
          {libero && (
            <div className="space-y-1.5 border-t pt-3">
              <Label>Già rientrato alla banca</Label>
              <p className="text-xs text-gray-500">
                Quanto la banca ha già recuperato su questo anticipo. Lascia vuoto se niente.
              </p>
              <Input
                type="text"
                inputMode="decimal"
                value={rientratoLibero}
                placeholder="0,00"
                onChange={(e) => setRientratoLibero(e.target.value)}
                className="text-right"
              />
              {scalato > 0 && (
                <p className="text-xs text-gray-600">
                  Resta da restituire alla banca{' '}
                  <span className="font-semibold text-amber-700">{formatEuro(daRestituire)}</span>
                </p>
              )}
            </div>
          )}

          {/* Rientri: quali acconti del cliente la banca ha trattenuto */}
          {!libero && (
          <div className="space-y-1.5 border-t pt-3">
            <Label>Acconti trattenuti dalla banca</Label>
            <p className="text-xs text-gray-500">
              Spunta gli acconti che la banca ha trattenuto per rientrare: scalano quello
              che le devi. Se un acconto lo hai incassato tu, lascialo com&apos;è.
            </p>

            {commesseIds.length === 0 ? (
              <p className="text-xs text-gray-400">
                Collega prima una commessa: gli acconti da scegliere sono i suoi.
              </p>
            ) : caricandoAcconti ? (
              <p className="text-xs text-gray-400">Carico gli acconti…</p>
            ) : acconti.length === 0 ? (
              <p className="text-xs text-gray-400">
                Nessun acconto ancora incassato su queste commesse.
              </p>
            ) : (
              <ul className="max-h-44 space-y-1 overflow-y-auto rounded border p-1">
                {acconti.map((a) => {
                  // Un acconto rientra su un solo anticipo: se se l'è già preso un altro,
                  // qui non si può spuntare, altrimenti gli stessi soldi rientrerebbero due volte.
                  const altrove = a.anticipo_id !== null && a.anticipo_id !== anticipo?.id
                  const scelto = accontiIds.includes(a.id)
                  return (
                    <li
                      key={a.id}
                      className={`flex items-center gap-2 rounded px-2 py-1.5 text-sm ${
                        altrove ? 'opacity-50' : scelto ? 'bg-emerald-50' : ''
                      }`}
                    >
                      <Checkbox
                        checked={scelto}
                        disabled={altrove}
                        aria-label={`Acconto del ${formatData(a.data_pagamento)} da ${formatEuro(a.importo)}`}
                        onCheckedChange={(v) =>
                          setAccontiIds((cur) =>
                            v === true ? [...cur, a.id] : cur.filter((x) => x !== a.id),
                          )
                        }
                      />
                      <span className="flex-1 min-w-0 truncate">
                        <span className="text-gray-700">{formatData(a.data_pagamento)}</span>
                        <span className="text-gray-400"> · {a.etichettaCommessa}</span>
                        {altrove && (
                          <span className="text-amber-700"> · già su un altro anticipo</span>
                        )}
                      </span>
                      <span className="shrink-0 font-medium text-gray-800">
                        {formatEuro(a.importo)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}

            {scalato > 0 && (
              <p className="text-xs text-gray-600">
                Rientrati <span className="font-medium text-emerald-700">{formatEuro(scalato)}</span>
                {' '}· resta da restituire alla banca{' '}
                <span className="font-semibold text-amber-700">{formatEuro(daRestituire)}</span>
              </p>
            )}
          </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annulla</Button>
          <Button onClick={handleSalva} disabled={saving || leggendo}>{saving ? 'Salvo…' : 'Salva'}</Button>
        </DialogFooter>
      </DialogContent>
      {anticipo && (
        <VisualizzatoreDistinta
          anticipoId={vediDistinta ? anticipo.id : null}
          nome={anticipo.descrizione || 'Anticipo'}
          onClose={chiudiVisualizzatore}
        />
      )}
    </Dialog>
  )
}
