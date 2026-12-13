'use client'

// Scelta del tubolare dal catalogo del motore inox, raggruppato in quadri e rettangolari
// (come nel programma originale).
import { InoxEngine as E } from '@/lib/inox/motore'

const GRUPPI = (['Q', 'R'] as const).map(sh => ({
  nome: sh === 'Q' ? 'Tubi quadri' : 'Tubi rettangolari',
  voci: Object.entries(E.CAT).filter(([, c]) => c.sh === sh)
    .sort((a, b) => a[1].A - b[1].A || a[1].B - b[1].B || a[1].s - b[1].s)
    .map(([k, c]) => ({ k, nome: `${c.A}×${c.B}×${String(c.s).replace('.', ',')}` })),
}))

export default function SceltaTubo({ valore, onCambia, misure, className = '', ...resto }: {
  valore: string
  /** Solo queste misure (es. il ferro: spessori 1,5 / 2 / 3) */
  misure?: string[]
  onCambia: (k: string) => void
  className?: string
  'aria-label'?: string
}) {
  return (
    <select
      value={valore}
      onChange={e => onCambia(e.target.value)}
      className={`h-11 rounded-md border bg-background px-2 text-base ${className}`}
      {...resto}
    >
      {GRUPPI.map(g => (
        <optgroup key={g.nome} label={g.nome}>
          {g.voci.filter(v => !misure || misure.includes(v.k) || v.k === valore).map(v => <option key={v.k} value={v.k}>{v.nome}</option>)}
        </optgroup>
      ))}
    </select>
  )
}
