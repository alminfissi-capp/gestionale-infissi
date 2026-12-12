'use client'

import Link from 'next/link'
import { Database, Store, Zap } from 'lucide-react'

const VOCI = [
  {
    href: '/rilievo/cantiere',
    icon: Zap,
    titolo: 'Rilievo in cantiere',
    descrizione: 'Voci da strutture FP PRO o disegnate, funziona anche senza rete',
    color: 'text-orange-600',
    bg: 'bg-orange-50 hover:bg-orange-100 border-orange-200',
  },
  {
    href: '/rilievo/inox',
    icon: Store,
    titolo: 'Vetrine inox',
    descrizione: 'Vetrine e porte in tubolare inox: disegno, tagli e costi',
    color: 'text-slate-700',
    bg: 'bg-slate-50 hover:bg-slate-100 border-slate-300',
  },
  {
    href: '/rilievo/impostazioni',
    icon: Database,
    titolo: 'Database e impostazioni',
    descrizione: 'Forme serramento e liste brevi di colori e vetri',
    color: 'text-gray-600',
    bg: 'bg-gray-50 hover:bg-gray-100 border-gray-200',
  },
]

export default function MenuRilievo() {
  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Rilievi e progettazione</h1>
      <p className="text-sm text-gray-500 mb-8">Seleziona un&apos;operazione</p>

      <div className="flex flex-col gap-4">
        {VOCI.map(({ href, icon: Icon, titolo, descrizione, color, bg }) => (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-5 rounded-xl border p-5 transition-colors ${bg}`}
          >
            <div className={`shrink-0 ${color}`}>
              <Icon className="h-8 w-8" />
            </div>
            <div>
              <p className={`text-base font-semibold ${color}`}>{titolo}</p>
              <p className="text-sm text-gray-500 mt-0.5">{descrizione}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
