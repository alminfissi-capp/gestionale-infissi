'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { getDistintaSignedUrl } from '@/actions/banche'

interface Props {
  /** L'anticipo di cui mostrare la distinta; null = chiuso. */
  anticipoId: string | null
  nome: string
  onClose: () => void
}

// Su telefono la stampa di un iframe non funziona (o stampa la pagina intera):
// li' Stampa apre il PDF in una nuova scheda, da cui si stampa col browser.
const isTelefono = () =>
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

/**
 * Distinta della banca allegata a un anticipo, sempre apribile e stampabile,
 * anche ad anticipo rimborsato. Il PDF si scarica come blob e si mostra da un
 * indirizzo locale: cosi' l'iframe e' della stessa origine e si puo' stampare.
 */
export default function VisualizzatoreDistinta({ anticipoId, nome, onClose }: Props) {
  const [src, setSrc] = useState<{ id: string; url: string } | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    if (!anticipoId) return
    let annullato = false
    let objectUrl: string | null = null
    ;(async () => {
      try {
        const firmato = await getDistintaSignedUrl(anticipoId)
        if (!firmato) throw new Error()
        const res = await fetch(firmato)
        if (!res.ok) throw new Error()
        const blob = new Blob([await res.arrayBuffer()], { type: 'application/pdf' })
        if (annullato) return
        objectUrl = URL.createObjectURL(blob)
        setSrc({ id: anticipoId, url: objectUrl })
      } catch {
        if (!annullato) {
          toast.error('Impossibile aprire la distinta')
          onClose()
        }
      }
    })()
    return () => {
      annullato = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [anticipoId, onClose])

  const url = src && src.id === anticipoId ? src.url : null
  const nomeFile = `Distinta ${nome}`.replace(/[\\/:*?"<>|]+/g, '-') + '.pdf'

  const stampa = () => {
    if (!url) return
    const finestra = iframeRef.current?.contentWindow
    if (isTelefono() || !finestra) {
      window.open(url, '_blank')
      return
    }
    try {
      finestra.focus()
      finestra.print()
    } catch {
      window.open(url, '_blank')
    }
  }

  return (
    <Dialog open={!!anticipoId} onOpenChange={(v) => !v && onClose()}>
      <DialogContent wide className="gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 flex-row items-center justify-between gap-3 border-b border-gray-200 p-3 pr-12 dark:border-gray-800">
          <DialogTitle className="truncate text-sm">Distinta · {nome}</DialogTitle>
          {url && (
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" className="gap-2" onClick={stampa}>
                <Printer className="h-4 w-4" /> Stampa
              </Button>
              <Button asChild variant="outline" size="sm" className="gap-2">
                <a href={url} download={nomeFile}>
                  <Download className="h-4 w-4" /> Scarica
                </a>
              </Button>
            </div>
          )}
        </DialogHeader>
        {url ? (
          <iframe ref={iframeRef} src={url} title={`Distinta ${nome}`} className="min-h-0 w-full flex-1 border-0 bg-white" />
        ) : (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carico la distinta…
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
