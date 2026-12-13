import { notFound } from 'next/navigation'
import { requireAccesso } from '@/lib/permessi'
import { getListinoInox, getProfiliArchivioInox, getProfiloCalcoloInox, getVetrina } from '@/actions/inox'
import { conVetriArchivio } from '@/lib/inox/listino'
import EditorVetrina from '@/components/inox/editor/EditorVetrina'

export const metadata = { title: 'Vetrina inox' }

export default async function VetrinaInoxPage({ params }: { params: Promise<{ id: string; vid: string }> }) {
  await requireAccesso('rilievo')
  const { id, vid } = await params
  const dati = await getVetrina(vid)
  if ('errore' in dati || dati.progetto.id !== id) notFound()
  const [profilo, archivio, profili] = await Promise.all([
    getProfiloCalcoloInox(dati.progetto.config_prev_fp_id, dati.progetto.percentuali),
    getListinoInox(),
    getProfiliArchivioInox(),
  ])
  return (
    <EditorVetrina
      vetrina={dati.vetrina}
      progettoId={id}
      progettoNome={dati.progetto.nome}
      // Tutti i vetri dell'archivio di oggi nel menu; i prezzi gia' copiati nel progetto restano
      listino={conVetriArchivio(dati.progetto.listino, 'errore' in archivio ? null : archivio)}
      profilo={'errore' in profilo ? null : profilo.profilo}
      disponibili={'errore' in profili ? [] : profili.profili}
    />
  )
}
