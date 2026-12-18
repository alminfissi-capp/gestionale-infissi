import { requireAccesso } from '@/lib/permessi'
import { getCertificato } from '@/actions/trasmittanza'
import CertificatoTrasmittanza, { STILE_CERTIFICATO } from '@/components/rilievo-fp/CertificatoTrasmittanza'
import BarraCertificato from '@/components/rilievo-fp/BarraCertificato'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Certificati di trasmittanza' }

// Legge solo la fotografia salvata all'emissione: la ristampa e' sempre identica.
export default async function CertificatiTrasmittanzaPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ c?: string }>
}) {
  await requireAccesso('rilievo')
  const { id } = await params
  const { c } = await searchParams
  const cert = await getCertificato({ id: c, rilievoId: id })
  if ('errore' in cert) return <p style={{ padding: 16 }}>{cert.errore}</p>
  return (
    <>
      <style>{STILE_CERTIFICATO}</style>
      <BarraCertificato rilievoId={id} differenze={cert.differenze} />
      <CertificatoTrasmittanza f={cert.fotografia} />
    </>
  )
}
