import { requireAccesso } from '@/lib/permessi'
import ElencoProgettiInox from '@/components/inox/ElencoProgettiInox'

export const metadata = { title: 'Vetrine inox' }

export default async function VetrineInoxPage() {
  await requireAccesso('rilievo')
  return <ElencoProgettiInox />
}
