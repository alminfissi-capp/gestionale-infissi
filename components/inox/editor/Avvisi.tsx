// Avvisi del motore ("Da controllare: …"), in cima alla colonna degli strumenti.
import { AlertTriangle } from 'lucide-react'

export default function Avvisi({ avvisi }: { avvisi: string[] }) {
  if (avvisi.length === 0) return null
  return (
    <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" /><p><b>Da controllare:</b> {avvisi.join(' · ')}</p>
    </div>
  )
}
