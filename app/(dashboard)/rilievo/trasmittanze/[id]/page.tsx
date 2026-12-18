import { requireAccesso } from '@/lib/permessi'
import { getTrasmittanzeRilievo } from '@/actions/trasmittanza'
import Trasmittanze from '@/components/rilievo-fp/Trasmittanze'

export const metadata = { title: 'Trasmittanze del rilievo' }

export default async function TrasmittanzeRilievoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAccesso('rilievo')
  const { id } = await params
  const dati = await getTrasmittanzeRilievo(id)
  if ('errore' in dati) return <p className="p-4 text-sm text-red-700">{dati.errore}</p>
  return <Trasmittanze rilievoId={id} dati={dati} />
}
