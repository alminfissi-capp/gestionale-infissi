'use client'

// Campo numerico che conferma all'uscita o con Invio (come "onchange" nel programma originale):
// un solo passo di cronologia per valore scritto, non uno per tasto.
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { leggiNumero } from '@/lib/inox/campi'

export default function CampoNumero({ etichetta, valore, onConferma, passo = '1', placeholder, vuotoNull = false, nonNegativo = false, className = '' }: {
  etichetta?: string
  valore: number | null | undefined
  onConferma: (n: number | null) => void
  passo?: string
  placeholder?: string
  /** Campo vuoto = null (misura automatica) */
  vuotoNull?: boolean
  /** Prezzi e quantita': un numero negativo diventa 0 */
  nonNegativo?: boolean
  className?: string
}) {
  const testoDi = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
  const [testo, setTesto] = useState(testoDi(valore))
  const [visto, setVisto] = useState(valore)
  if (visto !== valore) { setVisto(valore); setTesto(testoDi(valore)) }

  const conferma = () => {
    const r = leggiNumero(testo, { vuotoNull, nonNegativo })
    if (r === 'scarta') { setTesto(testoDi(valore)); return }
    setTesto(testoDi(r.valore))
    if (r.valore !== (valore ?? null)) onConferma(r.valore)
  }

  const campo = (
    <Input type="number" inputMode="decimal" step={passo} placeholder={placeholder} className={`h-11 text-base ${className}`} value={testo}
      onChange={e => setTesto(e.target.value)} onBlur={conferma} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
  )
  if (!etichetta) return campo
  return <label className="grid gap-1 text-sm text-muted-foreground">{etichetta}{campo}</label>
}
