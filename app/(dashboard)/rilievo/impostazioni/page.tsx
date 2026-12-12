import { getForme } from '@/actions/rilievo'
import ImpostazioniRilievo from '@/components/rilievo/ImpostazioniRilievo'

export const metadata = { title: 'Impostazioni Rilievi e progettazione' }

export default async function ImpostazioniRilievoPage() {
  const forme = await getForme()
  return <ImpostazioniRilievo forme={forme} />
}
