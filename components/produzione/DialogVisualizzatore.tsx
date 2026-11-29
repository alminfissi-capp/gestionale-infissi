'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { isPdf } from '@/lib/tipo-file'
import { timbraQrSuPdf, type QrDocumento } from '@/lib/qr-pdf'

interface Props {
  url: string | null
  nome: string
  onClose: () => void
  /**
   * QR della commessa da timbrare su ogni pagina dei PDF. Solo sulla copia
   * mostrata: l'originale in archivio non cambia. Da non passare dove il PDF
   * si firma o si invia (FirmaConferma, ordini di magazzino).
   */
  qr?: QrDocumento
}

/** Visualizzatore file (PDF/immagini) in una finestra dentro l'app, via iframe. */
export default function DialogVisualizzatore({ url, nome, onClose, qr }: Props) {
  const qrUrl = qr?.url ?? null
  const qrNumero = qr?.numero ?? ''
  const vuoleQr = !!url && !!qrUrl && isPdf(nome)
  const chiave = vuoleQr ? `${url}|${qrUrl}|${qrNumero}` : ''
  const [timbrato, setTimbrato] = useState<{ chiave: string; src: string } | null>(null)

  useEffect(() => {
    if (!vuoleQr || !url || !qrUrl) return
    let annullato = false
    let creato: string | null = null
    ;(async () => {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const bytes = await timbraQrSuPdf(await res.arrayBuffer(), { url: qrUrl, numero: qrNumero })
        creato = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: 'application/pdf' }))
        if (annullato) { URL.revokeObjectURL(creato); return }
        setTimbrato({ chiave, src: creato })
      } catch {
        if (annullato) return
        // Il documento si deve poter vedere comunque.
        toast.warning('Documento aperto senza QR: il PDF è protetto o non leggibile')
        setTimbrato({ chiave, src: url })
      }
    })()
    return () => {
      annullato = true
      if (creato) {
        URL.revokeObjectURL(creato)
        // Riaprendo lo stesso documento non si deve mostrare il blob ormai revocato.
        const revocato = creato
        setTimbrato((t) => (t?.src === revocato ? null : t))
      }
    }
  }, [vuoleQr, url, qrUrl, qrNumero, chiave])

  const src = !url ? null : !vuoleQr ? url : timbrato?.chiave === chiave ? timbrato.src : null

  return (
    <Dialog open={!!url} onOpenChange={(v) => !v && onClose()}>
      <DialogContent wide className="gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 flex-row items-center justify-between gap-3 border-b border-gray-200 p-3 pr-12 dark:border-gray-800">
          <DialogTitle className="truncate text-sm">{nome}</DialogTitle>
          {src && (
            <Button asChild variant="outline" size="sm" className="shrink-0 gap-2">
              <a href={src} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" /> Apri a schermo intero
              </a>
            </Button>
          )}
        </DialogHeader>
        {src ? (
          <iframe src={src} title={nome} className="min-h-0 w-full flex-1 border-0 bg-white" />
        ) : url ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Aggiunta del QR…
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
