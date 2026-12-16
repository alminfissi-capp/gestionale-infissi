'use client'

// Scheda di un progetto inox: nome, cliente, profilo di calcolo e percentuali, vetrine con il loro
// prezzo, totale del progetto. Il prezzo di ogni vetrina e' calcolato qui con lo stesso motore che
// usa il trasferimento sul server (calcolaVetrina), quindi i due numeri coincidono.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Copy, FileSignature, Loader2, Pencil, Percent, Plus, RefreshCw, Trash2, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PulsanteIndietro from '@/components/layout/PulsanteIndietro'
import {
  aggiornaPrezziDalListino, aggiornaProgettoInox, creaVetrina, duplicaVetrina, eliminaProgettoInox, eliminaVetrina,
  getPreventiviConProgettoInox, trasferisciInoxInPreventivi,
} from '@/actions/inox'
import type { ProfiloCalcoloFp } from '@/actions/calcolo-fp'
import { barreVetrina, calcolaVetrina, descrizioneSchema, prezzoUnitarioRiga } from '@/lib/inox/costi'
import { vetrineBloccate } from '@/lib/inox/disponibili'
import RiepilogoCosti from '@/components/rilievo-fp/RiepilogoCosti'
import { nomeCliente } from '@/lib/inox/cliente'
import { InoxEngine as E } from '@/lib/inox/motore'
import { formatEuro } from '@/lib/pricing'
import type { ProfiloCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { ProgettoInoxRow, VetrinaInoxRow } from '@/types/inox'
import ClienteProgettoInox from './ClienteProgettoInox'
import MiniaturaVetrina from './MiniaturaVetrina'
import PercentualiProgetto from './PercentualiProgetto'
import DialogTrasferimento, { type SceltaTrasferimento } from '@/components/rilievo-fp/DialogTrasferimento'

export interface PropsSchedaProgetto {
  progetto: ProgettoInoxRow
  vetrine: VetrinaInoxRow[]
  profili: ProfiloCalcoloFp[]
  /** Profilo del progetto con le sue percentuali; null = FP PRO non sincronizzato */
  profilo: ProfiloCalcolo | null
  /** Pulsanti in piu' (trasferimento, documenti officina) */
  azioni?: React.ReactNode
  /** Profili dell'archivio («tubo|finitura»); null = non letti, niente avviso di blocco */
  disponibili?: string[] | null
}

export default function SchedaProgettoInox({ progetto, vetrine, profili, profilo, azioni, disponibili = null }: PropsSchedaProgetto) {
  const router = useRouter()
  // Tornando dall'editor (anche col tasto Indietro del browser) i prezzi si rileggono dal server
  useEffect(() => { router.refresh() }, [router])
  const [inCorso, setInCorso] = useState<string | null>(null)
  const [nome, setNome] = useState(progetto.nome)
  const [cliente, setCliente] = useState(false)
  const [percentuali, setPercentuali] = useState(false)
  const [trasferimento, setTrasferimento] = useState<string[] | null>(null)

  const apriTrasferimento = async () => {
    if (vetrine.length === 0) { toast.error('Aggiungi almeno una vetrina'); return }
    if (!profilo) { toast.error('Scegli il profilo di calcolo del progetto'); return }
    setInCorso('trasf')
    const r = await getPreventiviConProgettoInox(progetto.id)
    setInCorso(null)
    setTrasferimento('errore' in r ? [] : r.preventivi)
  }
  const trasferisci = async (scelta: SceltaTrasferimento) => {
    setInCorso('trasf')
    const r = await trasferisciInoxInPreventivi(progetto.id, scelta ?? undefined)
    setInCorso(null)
    if ('errore' in r) { toast.error(r.errore); return }
    toast.success(scelta ? 'Vetrine aggiunte al preventivo' : 'Preventivo creato')
    router.push(`/preventivi/${r.preventivoId}`)
  }

  const calcoli = useMemo(() => new Map(vetrine.map(v => [v.id, profilo ? calcolaVetrina(v.progetto, v.minuti, profilo) : null])), [vetrine, profilo])
  const vociRiepilogo = useMemo(() => vetrine.flatMap(v => {
    const c = calcoli.get(v.id)
    if (!c) return []
    const p = E.migrate(v.progetto)
    return [{ quantita: v.quantita, larghezza: p.frame.L, altezza: p.frame.H, calcolo: c.voce }]
  }), [vetrine, calcoli])
  // Barre del progetto: ogni vetrina per la sua quantita' (barre ottimizzate vetrina per vetrina)
  // Vetrine che non passano al preventivo finche' i tubi non sono sistemati (stesso controllo del server)
  const bloccate = useMemo(() => (disponibili ? vetrineBloccate(vetrine, new Set(disponibili)) : new Map<string, string>()), [vetrine, disponibili])
  const barre = useMemo(() => barreVetrina(...vetrine.flatMap(v => { const c = calcoli.get(v.id); return c ? Array<typeof c.calc>(v.quantita).fill(c.calc) : [] })), [vetrine, calcoli])
  const unitario = (id: string) => prezzoUnitarioRiga(calcoli.get(id)?.voce.prezzo.imponibile ?? 0)
  const totale = vetrine.reduce((s, v) => s + unitario(v.id) * v.quantita, 0)

  const esegui = async (chiave: string, fn: () => Promise<{ errore: string } | object>, ok?: string) => {
    setInCorso(chiave)
    const r = await fn()
    setInCorso(null)
    if ('errore' in r) { toast.error(r.errore as string); return false }
    if (ok) toast.success(ok)
    router.refresh()
    return true
  }

  const profiloScelto = profili.find(p => p.fpId === progetto.config_prev_fp_id)

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <PulsanteIndietro fallback="/rilievo/inox" />

      <div className="space-y-3 rounded-xl border bg-white p-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid flex-1 gap-1 text-sm text-muted-foreground">
            Progetto
            <Input className="h-11 text-lg font-semibold text-foreground" value={nome} onChange={e => setNome(e.target.value)}
              onBlur={() => {
                const pulito = nome.trim()
                if (!pulito) { setNome(progetto.nome); toast.error('Il progetto deve avere un nome'); return }
                setNome(pulito)
                if (pulito !== progetto.nome) void esegui('nome', () => aggiornaProgettoInox(progetto.id, { nome: pulito }))
              }} />
          </label>
          <Button variant="outline" className="h-11" onClick={() => setCliente(true)}>
            <User className="size-4 mr-1" />{nomeCliente(progetto.cliente_snapshot) || 'Scegli il cliente'}<Pencil className="size-3 ml-2 text-muted-foreground" />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Profilo di calcolo
            <select className="h-11 rounded-md border bg-background px-2 text-base text-foreground" value={progetto.config_prev_fp_id ?? ''}
              onChange={e => void esegui('profilo', () => aggiornaProgettoInox(progetto.id, { config_prev_fp_id: e.target.value ? Number(e.target.value) : null }))}>
              {progetto.config_prev_fp_id === null && <option value="">—</option>}
              {profili.map(p => <option key={p.fpId} value={p.fpId}>{p.nome}</option>)}
            </select>
          </label>
          <Button variant="outline" className="h-11" onClick={() => setPercentuali(true)} disabled={!profiloScelto}><Percent className="size-4 mr-1" />Percentuali</Button>
          <Button variant="outline" className="h-11" disabled={inCorso === 'listino'}
            onClick={() => { if (confirm("Ricopiare i prezzi attuali dell'archivio inox in questo progetto? I prezzi di tubi, vetri e accessori di tutte le vetrine verranno sostituiti; restano i €/m scritti a mano nelle vetrine.")) void esegui('listino', () => aggiornaPrezziDalListino(progetto.id), "Prezzi aggiornati dall'archivio") }}>
            {inCorso === 'listino' ? <Loader2 className="size-4 mr-1 animate-spin" /> : <RefreshCw className="size-4 mr-1" />}Aggiorna prezzi dall&apos;archivio
          </Button>
        </div>
        {!profilo && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">Profilo di calcolo non trovato: sincronizza FP PRO o scegline un altro. Senza profilo i prezzi restano a zero.</p>}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Vetrine</h2>
          <div className="flex flex-wrap gap-2">
            {(['inox', 'ferro'] as const).map(m => (
              <Button key={m} className="h-11" variant={m === 'inox' ? 'default' : 'outline'} disabled={inCorso !== null && inCorso.startsWith('nuova')} onClick={async () => {
                setInCorso(`nuova-${m}`)
                const r = await creaVetrina(progetto.id, m)
                setInCorso(null)
                if ('errore' in r) toast.error(r.errore)
                else router.push(`/rilievo/inox/${progetto.id}/vetrina/${r.id}`)
              }}>{inCorso === `nuova-${m}` ? <Loader2 className="size-4 mr-1 animate-spin" /> : <Plus className="size-4 mr-1" />}Nuova vetrina {m === 'inox' ? 'inox' : 'in ferro'}</Button>
            ))}
          </div>
        </div>
        {vetrine.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">Nessuna vetrina: premi «Nuova vetrina inox» o «Nuova vetrina in ferro».</p>}
        {vetrine.map(v => {
          const c = calcoli.get(v.id)
          const p = E.migrate(v.progetto)
          return (
            <div key={v.id} className="flex items-center gap-3 rounded-xl border bg-white p-3">
              <Link href={`/rilievo/inox/${progetto.id}/vetrina/${v.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <MiniaturaVetrina progetto={v.progetto} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{v.posizione || `Vetrina ${p.frame.L}×${p.frame.H}`}{v.materiale === 'ferro' && <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium">ferro</span>}</p>
                  <p className="truncate text-sm text-muted-foreground">{descrizioneSchema(p)} · {p.frame.L}×{p.frame.H} · q.tà {v.quantita}</p>
                  {bloccate.has(v.id) && <p className="truncate text-xs font-medium text-destructive" title={bloccate.get(v.id)}>Bloccata per il preventivo: sistema {bloccate.get(v.id)}</p>}
                  {c && c.voce.avvisi.length > 0 && <p className="truncate text-xs text-amber-700">Da controllare: {c.voce.avvisi.length === 1 ? c.voce.avvisi[0] : `${c.voce.avvisi.length} avvisi`}</p>}
                </div>
              </Link>
              <div className="shrink-0 text-right">
                <p className="font-semibold tabular-nums">{formatEuro(unitario(v.id) * v.quantita)}</p>
                {v.quantita > 1 && <p className="text-xs text-muted-foreground tabular-nums">{formatEuro(unitario(v.id))} cad.</p>}
              </div>
              <Button variant="ghost" size="icon" aria-label="Duplica" onClick={() => void esegui(`dup${v.id}`, () => duplicaVetrina(v.id))}><Copy className="size-4" /></Button>
              <Button variant="ghost" size="icon" aria-label="Elimina" onClick={() => { if (confirm('Eliminare questa vetrina?')) void esegui(`del${v.id}`, () => eliminaVetrina(v.id)) }}><Trash2 className="size-4" /></Button>
            </div>
          )
        })}
        {vetrine.length > 0 && (
          <div className="flex justify-end gap-3 pt-1 text-lg">
            <span className="text-muted-foreground">Imponibile progetto</span><span className="font-bold tabular-nums">{formatEuro(totale)}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={() => void apriTrasferimento()} disabled={inCorso === 'trasf'}>
          {inCorso === 'trasf' ? <Loader2 className="size-4 mr-1 animate-spin" /> : <FileSignature className="size-4 mr-1" />}Trasferisci in Preventivi
        </Button>
        {azioni}
      </div>
      {vociRiepilogo.length > 0 && (
        <details className="rounded-xl border bg-white p-4">
          <summary className="cursor-pointer font-semibold">Riepilogo costi del progetto</summary>
          <div className="mt-3"><RiepilogoCosti voci={vociRiepilogo} barre={barre} /></div>
        </details>
      )}

      <div className="border-t pt-4">
        <Button variant="ghost" className="text-destructive" onClick={async () => {
          if (!confirm(`Eliminare il progetto «${progetto.nome}» con tutte le sue vetrine?`)) return
          const r = await eliminaProgettoInox(progetto.id)
          if ('errore' in r) toast.error(r.errore)
          else router.push('/rilievo/inox')
        }}><Trash2 className="size-4 mr-1" />Elimina progetto</Button>
      </div>

      {trasferimento && (
        <DialogTrasferimento aperta origine="progetto inox" cliente={progetto.cliente_snapshot} daRilievo={trasferimento} inCorso={inCorso === 'trasf'}
          onChiudi={() => setTrasferimento(null)} onScegli={s => void trasferisci(s)} />
      )}
      {cliente && (
        <ClienteProgettoInox aperto iniziale={progetto.cliente_snapshot} titolo="Cliente del progetto" conferma="Salva" onChiudi={() => setCliente(false)}
          onConferma={async c => { if (await esegui('cliente', () => aggiornaProgettoInox(progetto.id, { cliente_snapshot: c }))) setCliente(false) }} />
      )}
      {percentuali && profiloScelto && (
        <PercentualiProgetto aperta iniziali={progetto.percentuali ?? {}} profilo={profiloScelto.percentuali} inCorso={inCorso === 'perc'} onChiudi={() => setPercentuali(false)}
          onSalva={async p => { if (await esegui('perc', () => aggiornaProgettoInox(progetto.id, { percentuali: p }), 'Percentuali salvate')) setPercentuali(false) }} />
      )}
    </div>
  )
}
