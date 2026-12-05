'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Send } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { formatEuro } from '@/lib/pricing'
import { componiMessaggio, LABEL_PROMEMORIA } from '@/lib/promemoria-anticipi'
import {
  getPromemoriaAnticipo, inviaPromemoriaManuale, salvaPromemoriaAnticipo,
} from '@/actions/promemoria-anticipi'
import type { ContestoPromemoria } from '@/lib/promemoria-anticipi-db'

interface Props {
  anticipoId: string | null
  onClose: () => void
}

const formatDataOra = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Promemoria di pagamento al cliente di una fattura anticipata: interruttore, anteprima, invio a mano. */
export default function DialogPromemoriaAnticipo({ anticipoId, onClose }: Props) {
  const router = useRouter()
  const [ctx, setCtx] = useState<ContestoPromemoria | null>(null)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [attivi, setAttivi] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [inviando, setInviando] = useState(false)

  const carica = async (id: string) => {
    const c = await getPromemoriaAnticipo(id)
    setCtx(c)
    if (c) {
      setNome(c.nome)
      setEmail(c.email ?? '')
      setAttivi(c.attivi)
    }
  }

  useEffect(() => {
    if (!anticipoId) return
    let annullato = false
    setCtx(null)
    getPromemoriaAnticipo(anticipoId)
      .then((c) => {
        if (annullato) return
        setCtx(c)
        if (c) { setNome(c.nome); setEmail(c.email ?? ''); setAttivi(c.attivi) }
      })
      .catch(() => { if (!annullato) toast.error('Errore nel caricamento') })
    return () => { annullato = true }
  }, [anticipoId])

  const anteprima = ctx?.scadenza
    ? componiMessaggio({
        nomeCliente: nome,
        descrizione: ctx.descrizione,
        scadenza: ctx.scadenza,
        oggi: ctx.oggi,
        importo: ctx.importo,
        iban: ctx.iban,
        azienda: ctx.azienda,
        telefono: ctx.telefonoAzienda,
        email: ctx.emailAzienda,
      })
    : null

  const salva = async () => {
    if (!anticipoId) return
    setSalvando(true)
    try {
      await salvaPromemoriaAnticipo(anticipoId, { attivi, email, nome })
      toast.success(attivi ? 'Promemoria automatici attivi' : 'Salvato')
      router.refresh()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore nel salvataggio')
    } finally {
      setSalvando(false)
    }
  }

  const invia = async () => {
    if (!anticipoId) return
    if (!confirm(`Inviare adesso il promemoria a ${email.trim()}?`)) return
    setInviando(true)
    try {
      // Nome ed email scritti qui valgono anche per i prossimi invii.
      await salvaPromemoriaAnticipo(anticipoId, { attivi, email, nome })
      await inviaPromemoriaManuale(anticipoId, email, nome)
      toast.success('Promemoria inviato')
      await carica(anticipoId)
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore nell’invio')
    } finally {
      setInviando(false)
    }
  }

  return (
    <Dialog open={anticipoId !== null} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Promemoria di pagamento al cliente</DialogTitle>
        </DialogHeader>

        {!ctx ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
            <p className="text-sm text-gray-600">{ctx.descrizione || 'Anticipo'}</p>

            <div className="space-y-1.5 text-xs">
              {!ctx.scadenza && (
                <p className="rounded bg-rose-50 px-2 py-1.5 text-rose-700">L’anticipo non ha una data di scadenza: impostala per poter inviare i promemoria.</p>
              )}
              {ctx.fatturaPagata && (
                <p className="rounded bg-emerald-50 px-2 py-1.5 text-emerald-700">La fattura risulta già pagata su Fatture in Cloud: i promemoria automatici non partono.</p>
              )}
              {ctx.scadenza && ctx.scadenzaFattura && ctx.scadenzaFattura !== ctx.scadenza && (
                <p className="rounded bg-amber-50 px-2 py-1.5 text-amber-700">
                  Su Fatture in Cloud la fattura scade il {ctx.scadenzaFattura.split('-').reverse().join('/')}, l’anticipo il {ctx.scadenza.split('-').reverse().join('/')}: il promemoria usa la scadenza dell’anticipo. Controlla quale è giusta.
                </p>
              )}
              {!ctx.iban && (
                <p className="rounded bg-amber-50 px-2 py-1.5 text-amber-700">Nessun IBAN sulla linea di credito: il messaggio parte senza coordinate. Aggiungilo in Impostazioni → Linee di credito.</p>
              )}
              <p className="text-gray-500">
                {ctx.fonteImporto === 'fattura' && `Importo: ${formatEuro(ctx.importo ?? 0)} € ancora da pagare sulla fattura (Fatture in Cloud).`}
                {ctx.fonteImporto === 'commesse' && `Importo: ${formatEuro(ctx.importo ?? 0)} € a saldo delle commesse collegate (fattura non trovata su Fatture in Cloud).`}
                {ctx.fonteImporto === null && 'Importo non trovato (né fattura su Fatture in Cloud né commesse collegate): il messaggio parte senza importo.'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prom-nome">Cliente (Gentile…)</Label>
                <Input id="prom-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome Cognome" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prom-email">Email del cliente</Label>
                <Input id="prom-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@esempio.it" />
                {ctx.emailDaAnagrafica && <p className="text-[11px] text-gray-500">Trovata in anagrafica clienti</p>}
              </div>
            </div>

            <label htmlFor="prom-attivi" className="flex items-start gap-3 rounded-md border p-3">
              <Switch id="prom-attivi" checked={attivi} onCheckedChange={setAttivi} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">Promemoria automatici</span>
                <span className="block text-xs text-muted-foreground">
                  Partono da soli 15, 10 e 5 giorni prima della scadenza. Si fermano se l’anticipo è rimborsato o la fattura risulta pagata.
                </span>
              </span>
            </label>

            {anteprima && (
              <div className="space-y-1.5">
                <Label>Anteprima (come partirebbe oggi)</Label>
                <div className="rounded-md border bg-gray-50 p-3 text-sm">
                  <p className="mb-2 font-medium text-gray-800">Oggetto: {anteprima.oggetto}</p>
                  <p className="whitespace-pre-wrap text-gray-700">{anteprima.testo}</p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Invii</Label>
              {ctx.invii.length === 0 ? (
                <p className="text-xs text-gray-400">Nessun promemoria inviato.</p>
              ) : (
                <ul className="space-y-1 text-xs text-gray-600">
                  {ctx.invii.map((i) => (
                    <li key={i.inviato_at + i.tipo}>
                      {formatDataOra(i.inviato_at)} · {LABEL_PROMEMORIA[i.tipo]} · {i.email}
                      {i.importo !== null && ` · ${formatEuro(i.importo)} €`}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="shrink-0 gap-2">
          <Button variant="outline" onClick={onClose}>Annulla</Button>
          <Button variant="outline" onClick={invia} disabled={!ctx?.scadenza || inviando || salvando || !email.trim()}>
            <Send className="h-4 w-4 mr-1.5" />
            {inviando ? 'Invio…' : 'Invia ora'}
          </Button>
          <Button onClick={salva} disabled={!ctx || salvando || inviando}>{salvando ? 'Salvataggio…' : 'Salva'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
