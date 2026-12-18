'use client'

// Barra dei certificati (non stampata): Indietro, Stampa e avviso se oggi il calcolo uscirebbe diverso.
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import PulsanteIndietro from '@/components/layout/PulsanteIndietro'

export default function BarraCertificato({ rilievoId, differenze }: { rilievoId: string; differenze: string[] }) {
  return (
    <div className="space-y-2 border-b bg-white p-3 print:hidden">
      <div className="flex items-center justify-between gap-2">
        <PulsanteIndietro fallback={`/rilievo/trasmittanze/${rilievoId}`} />
        <Button className="h-11" onClick={() => window.print()}><Printer className="mr-1 size-4" />Stampa</Button>
      </div>
      {differenze.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-800">
          <p>Questo è il certificato emesso. Ricalcolando oggi uscirebbe diverso:</p>
          <ul className="list-disc pl-5">{differenze.map(d => <li key={d}>{d}</li>)}</ul>
          <p>Per un certificato aggiornato, emetterlo di nuovo dalla pagina Trasmittanze.</p>
        </div>
      )}
    </div>
  )
}
