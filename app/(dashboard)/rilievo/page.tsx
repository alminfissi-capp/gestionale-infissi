import { requireAccesso } from '@/lib/permessi'
import MenuRilievo from '@/components/rilievo/MenuRilievo'

export const metadata = { title: 'Rilievi e progettazione' }

export default async function RilievoPage() {
  await requireAccesso('rilievo')
  return <MenuRilievo />
}
