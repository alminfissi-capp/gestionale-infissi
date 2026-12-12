'use client'

// Barra della scheda officina (non stampata): Indietro e Stampa.
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import PulsanteIndietro from '@/components/layout/PulsanteIndietro'

export default function StampaOfficina({ progettoId }: { progettoId: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b bg-white p-3 print:hidden">
      <PulsanteIndietro fallback={`/rilievo/inox/${progettoId}`} />
      <Button className="h-11" onClick={() => window.print()}><Printer className="size-4 mr-1" />Stampa</Button>
    </div>
  )
}
