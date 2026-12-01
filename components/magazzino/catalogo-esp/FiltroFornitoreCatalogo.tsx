'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'

const TUTTI = '__tutti__'

interface Props {
  fornitori: { id: string; nome: string }[]
}

// Mostra solo gli articoli di un fornitore (catalogo_articoli.fornitore_principale_id).
// Si combina con la ricerca e con il reparto; cambiandolo si torna a pagina 1.
export default function FiltroFornitoreCatalogo({ fornitori }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const valore = params.get('fornitore') ?? TUTTI

  const cambia = (v: string) => {
    const p = new URLSearchParams(params.toString())
    if (v === TUTTI) p.delete('fornitore')
    else p.set('fornitore', v)
    p.delete('pagina')
    router.push(`${pathname}?${p.toString()}`)
  }

  return (
    <Select value={valore} onValueChange={cambia}>
      <SelectTrigger className="w-full sm:w-64">
        <SelectValue placeholder="Tutti i fornitori" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TUTTI}>Tutti i fornitori</SelectItem>
        {fornitori.map((f) => (
          <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
