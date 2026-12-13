'use client'

// Passo 4 · Costi: minuti per fase scritti a mano (con l'aiuto del motore accanto, che non entra
// nel prezzo), tabella dei costi come i rilievi FP, tubi con €/m da offerta, barre e distinta di
// taglio, impostazioni di taglio. Il prezzo e' calcolaVetrina, lo stesso del trasferimento.
import { useMemo } from 'react'
import RiepilogoCosti from '@/components/rilievo-fp/RiepilogoCosti'
import { Input } from '@/components/ui/input'
import { barreVetrina, calcolaVetrina, FASI_MINUTI } from '@/lib/inox/costi'
import { FINITURE, materialeDi, nomeFinitura, type Finitura } from '@/lib/inox/finiture'
import { InoxEngine as E } from '@/lib/inox/motore'
import type { ProfiloCalcolo } from '@/lib/fppro/calcolo/tipi'
import CampoNumero from './CampoNumero'
import type { Vetrina } from './useVetrina'

const { f0, f1, eur, kname, finName } = E.util
// Materiale della vetrina dalla finitura del primo tubo (una vetrina e' di un solo materiale)
const P0 = (p: { nodes: Record<string, { items: { fin: Finitura }[] }> }): Finitura => Object.values(p.nodes).flatMap(n => n.items)[0]?.fin ?? 'sat'
const NOMI_FASI = { taglio: 'Taglio', lavorazione: 'Lavorazione', montaggio: 'Montaggio', assemblaggio: 'Assemblaggio', posa: 'Posa in opera' } as const

export default function PassoCosti({ v, profilo }: { v: Vetrina; profilo: ProfiloCalcolo | null }) {
  const { p, calc, minuti, setMinuti, modifica } = v
  const risultato = useMemo(() => (profilo ? calcolaVetrina(p, minuti, profilo) : null), [p, minuti, profilo])
  const voci = useMemo(() => (risultato ? [{ quantita: 1, larghezza: p.frame.L, altezza: p.frame.H, calcolo: risultato.voce }] : []), [risultato, p.frame.L, p.frame.H])
  const barre = useMemo(() => barreVetrina(calc), [calc])
  const cut = p.cut

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border bg-white p-4">
          <h2 className="font-semibold">Minuti di manodopera</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FASI_MINUTI.map(f => (
              <CampoNumero key={f} etichetta={`${NOMI_FASI[f]} (min)`} valore={minuti[f] ?? 0}
                onConferma={n => setMinuti({ ...minuti, [f]: Math.max(0, n ?? 0) })} />
            ))}
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <p className="mb-1 font-medium">Per aiutarti a stimare</p>
            <p>Pezzi da tagliare: <b>{calc.stima.pezzi}</b> · Giunti da saldare: <b>{calc.stima.giunti}</b> · Cordoni: <b>{f1(calc.stima.cordoneM)} m</b></p>
            <p className="mt-1 text-xs text-muted-foreground">Sono conteggi del disegno: non entrano nel prezzo, contano solo i minuti che scrivi.</p>
          </div>
        </div>
        <div className="space-y-2 rounded-xl border bg-white p-4 text-sm">
          <h2 className="mb-1 text-base font-semibold">In breve</h2>
          {[
            ['Misure', `${f0(p.frame.L)} × ${f0(p.frame.H)} mm`],
            ['Ante / fissi', `${calc.cnt.a} / ${calc.cnt.f}`],
            ['Vetri', `${calc.glass.area.toFixed(2).replace('.', ',')} m²`],
            ['Acciaio', `${f0(calc.kgProf)} kg`],
            [`Barre da ${f0(cut.bar / 1000)} m`, String(calc.bars)],
            ['Materiali', eur(calc.mat)],
          ].map(([a, b]) => <div key={a} className="flex justify-between border-b py-1.5"><span className="text-muted-foreground">{a}</span><b className="tabular-nums">{b}</b></div>)}
        </div>
      </div>

      <div className="rounded-xl border bg-white p-4">
        <h2 className="mb-3 font-semibold">Costi e prezzo</h2>
        {risultato
          ? <RiepilogoCosti voci={voci} barre={barre} />
          : <p className="text-sm text-amber-700">Profilo di calcolo non trovato: scegline uno nella scheda del progetto per vedere il prezzo.</p>}
      </div>

      <div className="rounded-xl border bg-white p-4">
        <h2 className="mb-3 font-semibold">Tubi</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="p-2">Tubo</th><th className="p-2 text-right">Barre</th><th className="p-2 text-right">€ al metro</th><th className="p-2 text-right">Importo</th></tr></thead>
            <tbody>
              {calc.prof.map(x => {
                const chiave = `${x.k}|${x.f}`
                const forzato = p.prices.over[chiave]
                return (
                  <tr key={chiave} className="border-t">
                    <td className="p-2">{kname(x.k)} {finName(x.f)}</td>
                    <td className="p-2 text-right tabular-nums">{x.bars.length}</td>
                    <td className="p-2 text-right">
                      <Input type="number" step="0.001" className="ml-auto h-10 w-28 text-right text-base" placeholder={x.p.toFixed(2)} value={forzato ?? ''}
                        aria-label={`€ al metro ${kname(x.k)}`}
                        onChange={e => { const t = e.target.value; modifica(q => { const n = Number(t.replace(',', '.')); if (t === '' || !Number.isFinite(n)) delete q.prices.over[chiave]; else q.prices.over[chiave] = Math.max(0, n) }, { storia: false }) }} />
                    </td>
                    <td className="p-2 text-right tabular-nums">{eur(x.cost)}</td>
                  </tr>
                )
              })}
              <tr className="border-t font-semibold"><td className="p-2" colSpan={3}>Totale tubi</td><td className="p-2 text-right tabular-nums">{eur(calc.mProf)}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">€ al metro vuoto = peso × €/kg del listino ({FINITURE.filter(f => materialeDi(f) === materialeDi(P0(p))).map(f => `${eur(p.prices.kg[f] ?? 0)}/kg ${nomeFinitura(f)}`).join(', ')}).</p>
      </div>

      <div className="space-y-4 rounded-xl border bg-white p-4">
        <h2 className="font-semibold">Barre e tagli</h2>
        {calc.O.map(o => (
          <div key={o.key} className="space-y-1">
            <h3 className="text-sm font-semibold">{kname(o.k)} {finName(o.f)} · {o.bars.length} barre</h3>
            {o.over.length > 0 && <p className="text-sm text-red-600">{o.over.length} pezzi più lunghi della barra: serve una giunta.</p>}
            {o.bars.map((b, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-14 shrink-0 text-muted-foreground">Barra {i + 1}</span>
                <div className="flex h-7 flex-1 overflow-hidden rounded border bg-slate-100">
                  <div className="bg-slate-400" style={{ width: `${(100 * cut.trim) / cut.bar}%` }} />
                  {b.cuts.map((x, j) => (
                    <div key={j} title={`${x.mark} ${f1(x.len)}`} className="flex items-center justify-center truncate border-r border-white bg-sky-200 px-0.5" style={{ width: `${(100 * x.len) / cut.bar}%` }}>
                      {x.mark} · {f1(x.len)}
                    </div>
                  ))}
                </div>
                <span className="w-20 shrink-0 text-right">avanza <b>{f0(b.free)}</b></span>
              </div>
            ))}
          </div>
        ))}
        <details>
          <summary className="cursor-pointer font-medium">Distinta di taglio</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted-foreground"><th className="p-1.5">N.</th><th className="p-1.5">Pezzo</th><th className="p-1.5">Tubo</th><th className="p-1.5 text-right">Lunghezza</th><th className="p-1.5">Tagli</th><th className="p-1.5 text-right">Q.tà</th></tr></thead>
              <tbody>
                {calc.P.map((x, i) => (
                  <tr key={i} className="border-t">
                    <td className="p-1.5 font-bold">{x.mark}</td><td className="p-1.5">{x.el} – {x.part}</td><td className="p-1.5">{kname(x.k)} {finName(x.f)}</td>
                    <td className="p-1.5 text-right font-bold tabular-nums">{f1(x.len)}</td><td className="p-1.5">{x.ang}</td><td className="p-1.5 text-right tabular-nums">{x.q}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <details>
          <summary className="cursor-pointer font-medium">Taglio barre</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <CampoNumero etichetta="Barra (mm)" valore={cut.bar} onConferma={n => { if (n && n > 0) modifica(q => { q.cut.bar = n }) }} />
            <CampoNumero nonNegativo etichetta="Lama (mm)" passo="0.5" valore={cut.kerf} onConferma={n => modifica(q => { q.cut.kerf = n ?? 0 })} />
            <CampoNumero nonNegativo etichetta="Intestatura (mm)" valore={cut.trim} onConferma={n => modifica(q => { q.cut.trim = n ?? 0 })} />
            <CampoNumero nonNegativo etichetta="Sfrido minimo utile (mm)" valore={cut.rem} onConferma={n => modifica(q => { q.cut.rem = n ?? 0 })} />
          </div>
          <label className="mt-3 flex items-center gap-3">
            <input type="checkbox" className="size-5" checked={cut.full == 1} onChange={e => { const on = e.target.checked; modifica(q => { q.cut.full = on ? 1 : 0 }) }} />
            Conta le barre intere (altrimenti solo i metri usati)
          </label>
        </details>
      </div>
    </div>
  )
}
