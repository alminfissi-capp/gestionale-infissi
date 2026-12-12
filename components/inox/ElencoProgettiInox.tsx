'use client'

// Elenco dei progetti inox (Rilievi e progettazione -> Vetrine inox), a pagine da 60.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Plus, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import Paginazione from '@/components/ui/paginazione'
import PulsanteIndietro from '@/components/layout/PulsanteIndietro'
import { creaProgettoInox, getProgettiInox, type ProgettoInoxElenco } from '@/actions/inox'
import { nomeCliente } from '@/lib/inox/cliente'
import { formatEuro } from '@/lib/pricing'
import ClienteProgettoInox from './ClienteProgettoInox'

const data = (s: string) => new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })

export default function ElencoProgettiInox() {
  const router = useRouter()
  const [pagina, setPagina] = useState(1)
  const [elenco, setElenco] = useState<{ righe: ProgettoInoxElenco[]; totale: number } | null>(null)
  const [nuovo, setNuovo] = useState(false)
  const [nome, setNome] = useState('')

  useEffect(() => {
    let annullato = false
    getProgettiInox(pagina).then(r => {
      if (annullato) return
      if ('errore' in r) { toast.error(r.errore); setElenco({ righe: [], totale: 0 }) } else setElenco(r)
    })
    return () => { annullato = true }
  }, [pagina])

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <PulsanteIndietro fallback="/rilievo" />
      <div className="mt-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Vetrine inox</h1>
          <p className="text-sm text-muted-foreground">Vetrine e porte in tubolare inox: disegno, tagli e costi, poi in Preventivi.</p>
        </div>
        <Button className="h-11" onClick={() => { setNome(''); setNuovo(true) }}><Plus className="size-4 mr-1" />Nuovo progetto</Button>
      </div>

      {!elenco ? (
        <div className="flex justify-center p-8"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      ) : elenco.righe.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          <Store className="mx-auto mb-2 size-8" />
          <p className="font-medium">Nessun progetto inox</p>
          <p className="text-sm">Premi «Nuovo progetto» per disegnare la prima vetrina.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {elenco.righe.map(p => (
            <Link key={p.id} href={`/rilievo/inox/${p.id}`} className="flex items-center justify-between gap-3 rounded-xl border bg-white p-4 hover:bg-slate-50">
              <div className="min-w-0">
                <p className="truncate font-semibold">{p.nome}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {nomeCliente(p.cliente_snapshot) || 'Senza cliente'} · {p.vetrine === 1 ? '1 vetrina' : `${p.vetrine} vetrine`} · {data(p.updated_at)}
                </p>
              </div>
              <span className="shrink-0 font-semibold tabular-nums">{formatEuro(p.imponibile)}</span>
            </Link>
          ))}
          <Paginazione pagina={pagina} totale={elenco.totale} onPagina={setPagina} voci="progetti" className="pt-3" />
        </div>
      )}

      {nuovo && (
        <ClienteProgettoInox aperto iniziale={null} titolo="Nuovo progetto inox" conferma="Crea progetto" onChiudi={() => setNuovo(false)}
          onConferma={async c => {
            const r = await creaProgettoInox(nome, c)
            if ('errore' in r) { toast.error(r.errore); return }
            router.push(`/rilievo/inox/${r.id}`)
          }}>
          <label className="grid gap-1 text-sm text-muted-foreground">
            Nome del progetto (vuoto = nome del cliente)
            <Input className="h-11 text-base" value={nome} onChange={e => setNome(e.target.value)} placeholder="es. Negozio via Roma" />
          </label>
        </ClienteProgettoInox>
      )}
    </div>
  )
}
