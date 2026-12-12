import { notFound } from 'next/navigation'
import { requireAccesso } from '@/lib/permessi'
import { getProfiloCalcoloInox, getVetrina } from '@/actions/inox'
import EditorVetrina from '@/components/inox/editor/EditorVetrina'

export const metadata = { title: 'Vetrina inox' }

export default async function VetrinaInoxPage({ params }: { params: Promise<{ id: string; vid: string }> }) {
  await requireAccesso('rilievo')
  const { id, vid } = await params
  const dati = await getVetrina(vid)
  if ('errore' in dati || dati.progetto.id !== id) notFound()
  const profilo = await getProfiloCalcoloInox(dati.progetto.config_prev_fp_id, dati.progetto.percentuali)
  return (
    <EditorVetrina
      vetrina={dati.vetrina}
      progettoId={id}
      progettoNome={dati.progetto.nome}
      listino={dati.progetto.listino}
      profilo={'errore' in profilo ? null : profilo.profilo}
    />
  )
}
