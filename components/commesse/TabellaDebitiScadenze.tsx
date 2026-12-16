'use client'

// Scadenze ancora da pagare per categoria (fotografia a oggi): programmate, di cui scadute, da programmare, totale.
import { useMemo } from 'react'
import { formatEuro } from '@/lib/pricing'
import { NOMI_CATEGORIA, scadenzePerCategoria, type RiepilogoScadenze } from '@/lib/riepilogo-scadenze'
import type { ScadenzaRow } from '@/lib/statistiche-commesse'
import type { CategoriaScadenza } from '@/types/commessa'

const COLORE: Record<CategoriaScadenza, string> = {
  assegno: 'bg-teal-500', finanziamento: 'bg-indigo-500', utenza: 'bg-amber-500', tassa: 'bg-rose-500', altro: 'bg-gray-400',
}

function Importo({ v, n, classe = '' }: { v: number; n?: number; classe?: string }) {
  if (v === 0) return <span className="text-gray-300">—</span>
  return (
    <span className={classe}>
      {formatEuro(v)}
      {n !== undefined && <span className="ml-1 text-xs font-normal text-gray-400">({n})</span>}
    </span>
  )
}

function Celle({ r, forte = false }: { r: RiepilogoScadenze; forte?: boolean }) {
  return (
    <>
      <td className="px-3 py-2.5 text-right"><Importo v={r.programmate.importo} n={r.programmate.n} classe={forte ? 'font-semibold' : ''} /></td>
      <td className="px-3 py-2.5 text-right"><Importo v={r.scadute.importo} n={r.scadute.n} classe="font-medium text-red-600" /></td>
      <td className="px-3 py-2.5 text-right"><Importo v={r.daProgrammare.importo} n={r.daProgrammare.n} classe="text-amber-700" /></td>
    </>
  )
}

export default function TabellaDebitiScadenze({ scadenze, oggi }: { scadenze: ScadenzaRow[]; oggi: string }) {
  const t = useMemo(() => scadenzePerCategoria(scadenze, oggi), [scadenze, oggi])
  if (t.totale.totale === 0) return <p className="py-10 text-center text-sm text-gray-400">Nessuna scadenza da pagare</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm tabular-nums">
        <thead>
          <tr className="border-b text-xs uppercase tracking-wide text-gray-500">
            <th className="px-3 py-2 text-left font-medium">Categoria</th>
            <th className="px-3 py-2 text-right font-medium">Programmate da pagare</th>
            <th className="px-3 py-2 text-right font-medium">di cui scadute</th>
            <th className="px-3 py-2 text-right font-medium">Da programmare</th>
            <th className="px-3 py-2 text-right font-medium">Totale</th>
          </tr>
        </thead>
        <tbody>
          {t.righe.map(r => {
            const quota = t.totale.totale > 0 ? (r.totale / t.totale.totale) * 100 : 0
            return (
              <tr key={r.categoria} className={`border-b last:border-0 ${r.categoria === 'assegno' ? 'bg-teal-50/60' : ''}`}>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-gray-900">
                    <span className={`size-2.5 shrink-0 rounded-full ${COLORE[r.categoria]}`} />
                    {NOMI_CATEGORIA[r.categoria]}
                  </span>
                </td>
                <Celle r={r} />
                <td className="px-3 py-2.5 text-right">
                  <div className="font-semibold text-gray-900"><Importo v={r.totale} /></div>
                  {r.totale > 0 && (
                    <div className="ml-auto mt-1 flex w-24 items-center gap-1.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                        <div className={`h-full rounded-full ${COLORE[r.categoria]}`} style={{ width: `${quota}%` }} />
                      </div>
                      <span className="w-8 text-right text-[10px] text-gray-400">{Math.round(quota)}%</span>
                    </div>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-gray-300 bg-gray-50 font-semibold text-gray-900">
            <td className="px-3 py-3">Totale</td>
            <Celle r={t.totale} forte />
            <td className="px-3 py-3 text-right text-base">{formatEuro(t.totale.totale)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
