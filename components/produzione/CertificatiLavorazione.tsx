'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, FileText, Loader2, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deleteDocumentoProduzione, getDocumentoSignedUrl } from '@/actions/produzione-documenti'
import { caricaDocumentoCommessa } from '@/lib/upload-documento'
import { siApreNelBrowser } from '@/lib/tipo-file'
import type { QrDocumento } from '@/lib/qr-pdf'
import type { DocumentoCommessa } from '@/types/commessa'
import DialogVisualizzatore from './DialogVisualizzatore'

interface Props {
  commessaId: string
  documenti: DocumentoCommessa[]
  qr?: QrDocumento
}

const GRUPPI = [
  { tipo: 'certificato', titolo: 'Certificati', vuoto: 'Nessun certificato.' },
  { tipo: 'file_lavorazione', titolo: 'File di lavorazione', vuoto: 'Nessun file di lavorazione.' },
] as const

/**
 * Certificati dei serramenti e file di lavorazione della commessa, in qualsiasi
 * formato. PDF e immagini si aprono nel visualizzatore (col QR sui PDF), il
 * resto (DXF, STEP, ZIP...) si scarica.
 */
export default function CertificatiLavorazione({ commessaId, documenti, qr }: Props) {
  const router = useRouter()
  const [inCorso, setInCorso] = useState<string | null>(null)
  const [viewer, setViewer] = useState<{ url: string; nome: string } | null>(null)

  const carica = async (tipo: string, lista: FileList | null, input: HTMLInputElement) => {
    const files = Array.from(lista ?? [])
    if (files.length === 0) return
    setInCorso(tipo)
    let caricati = 0
    try {
      // In sequenza, nell'ordine scelto; dal browser dritto su Supabase, cosi'
      // passano anche i file sopra i ~4,5 MB.
      for (const file of files) {
        let errore: string | null
        try {
          errore = await caricaDocumentoCommessa(file, file.name, commessaId, tipo)
        } catch {
          errore = 'Caricamento non riuscito: riprova'
        }
        if (errore) toast.error(`${file.name}: ${errore}`)
        else caricati++
      }
      if (caricati > 0) {
        toast.success(caricati === 1 ? 'File caricato' : `${caricati} file caricati`)
        router.refresh()
      }
    } finally {
      setInCorso(null)
      input.value = ''
    }
  }

  const apri = async (d: DocumentoCommessa) => {
    const url = await getDocumentoSignedUrl(d.storage_path)
    if (!url) { toast.error('Impossibile aprire il file'); return }
    if (siApreNelBrowser(d.nome_file)) {
      setViewer({ url, nome: d.nome_file })
      return
    }
    // Supabase lo manda come allegato col nome originale: si scarica, la pagina resta.
    const sep = url.includes('?') ? '&' : '?'
    window.location.href = `${url}${sep}download=${encodeURIComponent(d.nome_file)}`
  }

  const elimina = async (d: DocumentoCommessa) => {
    if (!confirm(`Eliminare ${d.nome_file}?`)) return
    try {
      await deleteDocumentoProduzione(d.id, d.storage_path)
      toast.success('File eliminato')
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore')
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
        Certificati e file di lavorazione
      </h2>

      {GRUPPI.map((g) => {
        const elenco = documenti.filter((d) => d.tipo_documento === g.tipo)
        const inputId = `carica-${g.tipo}`
        return (
          <div key={g.tipo} className="space-y-2">
            <div className="relative flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">{g.titolo}</h3>
              <input
                id={inputId}
                type="file"
                multiple
                className="sr-only"
                onChange={(e) => void carica(g.tipo, e.target.files, e.target)}
              />
              <Button asChild size="sm" variant="outline" disabled={inCorso !== null}>
                <label htmlFor={inputId} className="cursor-pointer gap-2">
                  {inCorso === g.tipo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {inCorso === g.tipo ? 'Caricamento...' : 'Carica'}
                </label>
              </Button>
            </div>

            {elenco.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-gray-500 dark:text-gray-400">
                {g.vuoto}
              </p>
            ) : (
              <div className="space-y-1.5">
                {elenco.map((d) => {
                  const scarica = !siApreNelBrowser(d.nome_file)
                  return (
                    <div key={d.id} className="flex items-center gap-3 rounded-lg border border-gray-200 p-2.5 dark:border-gray-800">
                      {scarica
                        ? <Download className="h-4 w-4 shrink-0 text-gray-400" />
                        : <FileText className="h-4 w-4 shrink-0 text-gray-400" />}
                      <button
                        type="button"
                        onClick={() => void apri(d)}
                        title={scarica ? 'Scarica' : 'Apri'}
                        className="min-w-0 flex-1 truncate text-left text-sm text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {d.nome_file}
                      </button>
                      <Button
                        variant="ghost" size="sm" className="h-8 w-8 shrink-0 p-0 text-red-600"
                        onClick={() => void elimina(d)} aria-label="Elimina"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      <DialogVisualizzatore
        url={viewer?.url ?? null}
        nome={viewer?.nome ?? ''}
        onClose={() => setViewer(null)}
        qr={qr}
      />
    </section>
  )
}
