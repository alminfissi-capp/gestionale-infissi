'use client'

// Cliente di un progetto inox con lo stesso modulo dei preventivi (ricerca in anagrafica o scheda
// completa). Come nel rilievo: un cliente scritto a mano gia' in anagrafica si collega, uno nuovo
// si registra subito. Qui si lavora sempre con la rete, quindi l'anagrafica arriva dal server.
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { createCliente, getClienti } from '@/actions/clienti'
import StepCliente from '@/components/preventivi/StepCliente'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { azioneCliente, snapshotDalModulo, snapshotPerModulo } from '@/lib/rilievo-cliente'
import type { Cliente } from '@/types/cliente'
import type { ClienteSnapshot } from '@/types/preventivo'
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'

const VUOTO: ClienteSnapshot = {
  tipo: 'privato', ragione_sociale: null, nome: null, cognome: null, telefono: null, email: null, indirizzo: null,
  via: null, civico: null, cap: null, citta: null, provincia: null, nazione: null, codice_sdi: null, cantiere: null, cf_piva: null,
}

export default function ClienteProgettoInox({ aperto, iniziale, titolo, conferma, onChiudi, onConferma, children }: {
  aperto: boolean
  iniziale: ClienteSnapshotRilievo | null
  titolo: string
  conferma: string
  onChiudi: () => void
  onConferma: (c: ClienteSnapshotRilievo) => Promise<void> | void
  /** Campi in piu' sopra il cliente (es. nome del progetto) */
  children?: React.ReactNode
}) {
  const [clienti, setClienti] = useState<Cliente[]>([])
  const [clienteId, setClienteId] = useState<string | null>(iniziale?.clienteId ?? null)
  const [snapshot, setSnapshot] = useState<ClienteSnapshot>(() => (iniziale ? snapshotPerModulo(iniziale) : VUOTO))
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!aperto) return
    let annullato = false
    getClienti().then(c => { if (!annullato) setClienti(c) }).catch(() => toast.error('Anagrafica clienti non caricata'))
    return () => { annullato = true }
  }, [aperto])

  const conferma_ = async () => {
    let c = snapshotDalModulo(snapshot, clienteId)
    const haNome = c.tipo === 'azienda' ? !!c.ragione_sociale : !!(c.nome || c.cognome)
    if (!haNome) { toast.error(c.tipo === 'azienda' ? 'Scrivi la ragione sociale' : 'Scrivi almeno nome o cognome'); return }
    setSalvando(true)
    try {
      const azione = azioneCliente(c, clienti, true)
      if (azione && azione !== 'crea') {
        c = { ...c, clienteId: azione.collega }
        toast.info('Cliente già in anagrafica: collegato alla sua scheda')
      } else if (azione === 'crea') {
        try {
          const { id } = await createCliente({
            tipo: c.tipo, ragione_sociale: c.ragione_sociale, nome: c.nome, cognome: c.cognome, telefono: c.telefono, email: c.email,
            via: c.via, civico: c.civico, cap: c.cap, citta: c.citta, provincia: c.provincia, nazione: c.nazione,
            codice_sdi: c.codice_sdi, cantiere: c.cantiere, cf_piva: c.cf_piva,
          })
          c = { ...c, clienteId: id }
          toast.success('Cliente registrato in anagrafica')
        } catch {
          toast.warning('Cliente non registrato ora: lo sarà al trasferimento in Preventivi')
        }
      }
      await onConferma(c)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aperto} onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="flex max-h-[100dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle>{titolo}</DialogTitle>
          <DialogDescription>Cerca in anagrafica o compila la scheda, come nei preventivi.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {children}
          <StepCliente clienti={clienti} clienteId={clienteId} clienteSnapshot={snapshot} numero=""
            onClienteIdChange={setClienteId} onSnapshotChange={setSnapshot} onNumeroChange={() => {}} showNumero={false} />
        </div>
        <DialogFooter className="border-t px-4 py-3">
          <Button variant="ghost" className="h-11" onClick={onChiudi}>Annulla</Button>
          <Button className="h-11" disabled={salvando} onClick={() => void conferma_()}>
            {salvando && <Loader2 className="mr-2 size-4 animate-spin" />}{conferma}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
