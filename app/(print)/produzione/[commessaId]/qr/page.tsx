import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { requireAccesso } from '@/lib/permessi'
import { getCommessaProduzione } from '@/actions/produzione'
import { etichettaCommessa, urlQrCommessa } from '@/lib/qr-commessa'
import StampaEtichetteQr from '@/components/produzione/StampaEtichetteQr'

export const dynamic = 'force-dynamic'

export default async function StampaQrCommessaPage({
  params,
}: {
  params: Promise<{ commessaId: string }>
}) {
  await requireAccesso('produzione')
  const { commessaId } = await params
  const commessa = await getCommessaProduzione(commessaId)
  if (!commessa) notFound()

  // L'indirizzo di produzione se c'e'; altrimenti quello da cui si e' arrivati.
  const h = await headers()
  const origin =
    process.env.NEXT_PUBLIC_APP_URL ||
    `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host') ?? 'localhost:3000'}`

  const svg = await QRCode.toString(urlQrCommessa(origin, commessa.id), {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
  })

  return (
    <StampaEtichetteQr
      commessaId={commessa.id}
      svg={svg}
      numero={etichettaCommessa(commessa.numero_commessa)}
      cliente={commessa.cliente_nome}
    />
  )
}
