'use client'

import { useState } from 'react'
import { Check, ChevronsUpDown, PencilLine, Warehouse } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command'
import { cn } from '@/lib/utils'
import type { CommessaOpzione } from '@/types/produzione'

interface Props {
  value: string
  onChange: (value: string) => void
  commesse: CommessaOpzione[]
  /** Valore speciale "nessuna commessa" */
  magazzino: string
  /** Valore speciale "nominativo scritto a mano" */
  altro: string
  /** Chiamato scegliendo "Altro nominativo" con il testo gia' cercato. */
  onAltro: (testoCercato: string) => void
}

/**
 * Scelta della commessa nel dialog ordine dal magazzino. "Altro nominativo" e
 * "Magazzino" stanno sotto la ricerca, fuori dal filtro: restano sempre a
 * portata senza scorrere l'elenco delle commesse.
 */
export default function SceltaCommessaOrdine({ value, onChange, commesse, magazzino, altro, onAltro }: Props) {
  const [open, setOpen] = useState(false)
  const [cerca, setCerca] = useState('')

  const scelta = commesse.find((c) => c.id === value)
  const etichetta =
    value === magazzino ? 'Magazzino (nessuna commessa)'
    : value === altro ? '✎ Altro nominativo'
    : scelta ? `${scelta.numero_commessa || 'Senza numero'} — ${scelta.cliente_nome}`
    : 'Seleziona commessa'

  const scegli = (v: string) => {
    onChange(v)
    setOpen(false)
    setCerca('')
  }

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setCerca('') }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox"
          className="w-full justify-between font-normal h-9 px-3">
          <span className="truncate">{etichetta}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0" align="start"
        style={{ width: 'max(var(--radix-popover-trigger-width), 18rem)' }}>
        <Command>
          <CommandInput placeholder="Cerca per numero o cliente…" value={cerca} onValueChange={setCerca} />
          <div className="border-b p-1">
            <button type="button" onClick={() => { onAltro(cerca.trim()); scegli(altro) }}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm font-medium hover:bg-accent">
              <PencilLine className="h-4 w-4 shrink-0" />
              <span className="truncate">
                Altro nominativo{cerca.trim() ? `: “${cerca.trim()}”` : '…'}
              </span>
            </button>
            <button type="button" onClick={() => scegli(magazzino)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
              <Warehouse className="h-4 w-4 shrink-0" />
              Magazzino (nessuna commessa)
            </button>
          </div>
          <CommandList>
            <CommandEmpty>Nessuna commessa trovata</CommandEmpty>
            <CommandGroup>
              {commesse.map((c) => (
                <CommandItem key={c.id} value={`${c.numero_commessa} ${c.cliente_nome} ${c.id}`}
                  onSelect={() => scegli(c.id)}>
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', value === c.id ? 'opacity-100' : 'opacity-0')} />
                  <span className="font-medium shrink-0">{c.numero_commessa || 'Senza numero'}</span>
                  <span className="ml-2 truncate text-muted-foreground">{c.cliente_nome}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
