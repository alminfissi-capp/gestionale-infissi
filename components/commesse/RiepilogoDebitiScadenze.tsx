// Quanto dobbiamo ai fornitori, a colpo d'occhio, in cima a Commesse / Scadenze
import Link from 'next/link'
import { formatEuro } from '@/lib/pricing'
import type { RiepilogoScadenze } from '@/lib/riepilogo-scadenze'

const quante = (n: number) => `${n} ${n === 1 ? 'scadenza' : 'scadenze'}`

export default function RiepilogoDebitiScadenze({ r, daProgrammareId }: { r: RiepilogoScadenze; daProgrammareId: string }) {
  return (
    <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-3">
      <div>
        <p className="text-sm text-gray-500">Programmate da pagare</p>
        <p className="text-2xl font-bold tabular-nums text-gray-900">{formatEuro(r.programmate.importo)}</p>
        <p className="text-xs text-gray-500">
          {quante(r.programmate.n)}
          {r.scadute.n > 0 && <span className="font-medium text-red-600"> · di cui scadute {formatEuro(r.scadute.importo)} ({r.scadute.n})</span>}
        </p>
      </div>
      <Link href={`/commesse/${daProgrammareId}`} className="rounded-lg hover:bg-amber-50 sm:-m-2 sm:p-2">
        <p className="text-sm text-gray-500">Da programmare</p>
        <p className="text-2xl font-bold tabular-nums text-amber-700">{formatEuro(r.daProgrammare.importo)}</p>
        <p className="text-xs text-gray-500">{quante(r.daProgrammare.n)} senza data</p>
      </Link>
      <div className="sm:border-l sm:pl-4">
        <p className="text-sm text-gray-500">Totale da pagare ai fornitori</p>
        <p className="text-2xl font-bold tabular-nums text-gray-900">{formatEuro(r.totale)}</p>
        <p className="text-xs text-gray-500">programmate + da programmare</p>
      </div>
    </div>
  )
}
