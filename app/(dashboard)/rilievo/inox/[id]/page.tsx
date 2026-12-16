import { notFound } from 'next/navigation'
import { requireAccesso } from '@/lib/permessi'
import { getProfiliArchivioInox, getProfiloCalcoloInox, getProgettoInox } from '@/actions/inox'
import { getProfiliCalcoloFp } from '@/actions/calcolo-fp'
import SchedaProgettoInox from '@/components/inox/SchedaProgettoInox'
import DocumentiOfficina from '@/components/inox/DocumentiOfficina'

export const metadata = { title: 'Progetto inox' }

export default async function ProgettoInoxPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAccesso('rilievo')
  const { id } = await params
  const dati = await getProgettoInox(id)
  if ('errore' in dati) notFound()
  const [profili, profilo, archivio] = await Promise.all([
    getProfiliCalcoloFp(),
    getProfiloCalcoloInox(dati.progetto.config_prev_fp_id, dati.progetto.percentuali),
    getProfiliArchivioInox(),
  ])
  return (
    <SchedaProgettoInox
      progetto={dati.progetto}
      vetrine={dati.vetrine}
      profili={'errore' in profili ? [] : profili}
      profilo={'errore' in profilo ? null : profilo.profilo}
      disponibili={'errore' in archivio ? null : archivio.profili}
      azioni={dati.vetrine.length > 0 ? <DocumentiOfficina progettoId={id} /> : null}
    />
  )
}
