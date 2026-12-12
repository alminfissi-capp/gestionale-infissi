'use client'

// Campo numerico che conferma all'uscita o con Invio (come "onchange" nel programma originale):
// un solo passo di cronologia per valore scritto, non uno per tasto.
import { useState } from 'react'
import { Input } from '@/components/ui/input'

export default function CampoNumero({ etichetta, valore, onConferma, passo = '1', placeholder, vuotoNull = false, className = '' }: {
  etichetta?: string
  valore: number | null | undefined
  onConferma: (n: number | null) => void
  passo?: string
  placeholder?: string
  /** Campo vuoto = null (misura automatica) */
  vuotoNull?: boolean
  className?: string
}) {
  const testoDi = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
  const [testo, setTesto] = useState(testoDi(valore))
  const [visto, setVisto] = useState(valore)
  if (visto !== valore) { setVisto(valore); setTesto(testoDi(valore)) }

  const conferma = () => {
    const t = testo.trim().replace(',', '.')
    if (t === '') { if (vuotoNull) { if (valore !== null) onConferma(null) } else setTesto(testoDi(valore)); return }
    const n = Number(t)
    if (!Number.isFinite(n)) { setTesto(testoDi(valore)); return }
    if (n !== valore) onConferma(n)
  }

  const campo = (
    <Input type="number" inputMode="decimal" step={passo} placeholder={placeholder} className={`h-11 text-base ${className}`} value={testo}
      onChange={e => setTesto(e.target.value)} onBlur={conferma} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
  )
  if (!etichetta) return campo
  return <label className="grid gap-1 text-sm text-muted-foreground">{etichetta}{campo}</label>
}
