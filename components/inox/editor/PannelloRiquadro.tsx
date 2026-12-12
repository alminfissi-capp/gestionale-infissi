'use client'

// Pannello del riquadro scelto nel disegno (passo Forma): tipo, cerniere, ante, dividi/togli,
// misure precise. Stessi testi e stesse operazioni del programma originale (drawCellPanel).
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { InoxEngine as E, type TipoCella } from '@/lib/inox/motore'
import CampoNumero from './CampoNumero'
import type { Vetrina } from './useVetrina'

const NOMI: Record<TipoCella, string> = { F: 'Vetro fisso', A: 'Anta', AA: 'Doppia anta' }

function Icona({ tipo }: { tipo: TipoCella }) {
  const vetro = { fill: '#9fd3e6', stroke: 'currentColor', strokeWidth: 3 }
  const tratt = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeDasharray: '4 3' }
  return (
    <svg viewBox="0 0 44 56" className="h-12 w-10">
      {tipo === 'AA' ? (
        <><rect x="3" y="3" width="18" height="50" {...vetro} /><rect x="23" y="3" width="18" height="50" {...vetro} /><path d="M21 3 L3 28 L21 53 M23 3 L41 28 L23 53" {...tratt} /></>
      ) : (
        <rect x="3" y="3" width="38" height="50" {...vetro} />
      )}
      {tipo === 'F' && <text x="22" y="35" textAnchor="middle" fontSize="16" fontWeight="700" fill="currentColor">F</text>}
      {tipo === 'A' && <path d="M41 3 L3 28 L41 53" {...tratt} />}
    </svg>
  )
}

function Scelta<T extends string>({ voci, valore, onScegli, colonne = 2 }: { voci: { v: T; testo: React.ReactNode }[]; valore: T; onScegli: (v: T) => void; colonne?: 2 | 3 }) {
  return (
    <div className={`grid gap-2 ${colonne === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {voci.map(x => (
        <button key={x.v} type="button" onClick={() => onScegli(x.v)}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border-2 p-2 text-sm font-medium ${valore === x.v ? 'border-red-600 bg-red-50' : 'border-border bg-white hover:border-foreground'}`}>
          {x.testo}
        </button>
      ))}
    </div>
  )
}

export default function PannelloRiquadro({ v, selC, onSeleziona }: { v: Vetrina; selC: number; onSeleziona: (id: number) => void }) {
  const { p, calc, modifica } = v
  const f = E.findCell(p, selC)
  if (!f) return <div className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Riquadro</h2><p className="text-sm text-muted-foreground">Tocca un riquadro nel disegno.</p></div>
  const { col, row } = f
  const c = calc.layout.cells.find(x => x.id === selC)
  const f0 = E.util.f0
  const info = c ? (c.type === 'F'
    ? [`Vetro ${f0(c.glass.x1 - c.glass.x0)} × ${f0(c.glass.y1 - c.glass.y0)} mm`]
    : c.leaves.map((l, i) => `${c.leaves.length > 1 ? (i ? 'Anta destra' : 'Anta sinistra') : 'Anta'} ${f0(l.w)} × ${f0(l.h)} mm`)) : []
  const cella = (q: typeof p) => E.findCell(q, selC)

  return (
    <div className="space-y-4 rounded-xl border bg-white p-4">
      <div>
        <h2 className="mb-2 font-semibold">Questo riquadro è…</h2>
        <Scelta colonne={3} valore={row.type} onScegli={t => {
          modifica(q => { const r = cella(q)!.row; r.type = t; r.hinge = r.hinge || 'SX' })
          if (t === 'A' && !col.soglia) toast('Anta: ricordati di scegliere da che lato vanno le cerniere.')
        }} voci={(['F', 'A', 'AA'] as const).map(t => ({ v: t, testo: <><Icona tipo={t} />{NOMI[t]}</> }))} />
      </div>

      {row.type === 'A' && (
        <div>
          <h3 className="mb-2 text-sm font-medium text-muted-foreground">Cerniere</h3>
          <Scelta valore={row.hinge === 'DX' ? 'DX' : 'SX'} onScegli={h => modifica(q => { cella(q)!.row.hinge = h })}
            voci={[{ v: 'SX', testo: 'a sinistra' }, { v: 'DX', testo: 'a destra' }]} />
        </div>
      )}

      {row.type === 'AA' && c && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Larghezza delle ante</h3>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="size-5" checked={row.split == null}
              onChange={e => { const uguali = e.target.checked; modifica(q => { cella(q)!.row.split = uguali ? null : E.util.r1((c.box.x1 - c.box.x0) / 2) }) }} />
            Ante uguali
          </label>
          <CampoNumero etichetta="Anta sinistra larga (mm)" valore={Math.round(c.leaves[0].w)}
            onConferma={n => { if (n !== null) modifica(q => { cella(q)!.row.split = E.util.r1(n + (c.leaves[0].x0 - c.box.x0) + q.frame.gCen / 2) }) }} />
          <h3 className="pt-1 text-sm font-medium text-muted-foreground">Anta che si apre per prima</h3>
          <Scelta valore={row.active === 'DX' ? 'DX' : 'SX'} onScegli={a => modifica(q => { cella(q)!.row.active = a })}
            voci={[{ v: 'SX', testo: 'sinistra' }, { v: 'DX', testo: 'destra' }]} />
        </div>
      )}

      {info.length > 0 && <p className="text-sm text-muted-foreground">{info.map(t => <span key={t} className="block">{t}</span>)}</p>}

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-muted-foreground">Dividi o unisci</h3>
        <Button variant="outline" className="h-11 w-full justify-start" onClick={() => { modifica(q => E.ops.splitV(q, selC)); toast('Fatto: tocca il nuovo riquadro a destra per sceglierne il tipo.') }}>⇆ Dividi in due, affiancati</Button>
        <Button variant="outline" className="h-11 w-full justify-start" onClick={() => { modifica(q => E.ops.splitH(q, selC)); toast('Fatto: tocca il nuovo riquadro sotto per sceglierne il tipo.') }}>⇅ Dividi in due, uno sopra l&apos;altro</Button>
        <Button variant="outline" className="h-11 w-full justify-start text-destructive" disabled={p.frame.cols.length < 2 && col.rows.length < 2}
          onClick={() => { modifica(q => { if (cella(q)!.col.rows.length > 1) E.ops.removeRow(q, selC); else E.ops.removeCol(q, selC) }); onSeleziona(p.frame.cols[0].rows[0].id) }}>
          Togli questo riquadro (unisci al vicino)
        </Button>
      </div>

      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">Misure precise</summary>
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <CampoNumero etichetta="Larghezza colonna (mm)" placeholder="automatica" vuotoNull valore={col.w}
              onConferma={n => modifica(q => { cella(q)!.col.w = n !== null && n > 0 ? n : null })} />
            <CampoNumero etichetta="Altezza riquadro (mm)" placeholder="automatica" vuotoNull valore={row.h}
              onConferma={n => modifica(q => { cella(q)!.row.h = n !== null && n > 0 ? n : null })} />
          </div>
          <p className="text-sm text-muted-foreground">Misure dal centro dei montanti. Lascia vuoto per dividere in parti uguali.</p>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="size-5" checked={col.soglia} onChange={e => { const s = e.target.checked; modifica(q => { cella(q)!.col.soglia = s }) }} />
            Profilo del telaio a terra sotto questa colonna
          </label>
          <div className="grid grid-cols-2 gap-2">
            <CampoNumero etichetta="Spazio anta-pavimento (mm)" passo="0.5" valore={p.frame.gPav} onConferma={n => modifica(q => { q.frame.gPav = n ?? 0 })} />
            <CampoNumero etichetta="Spazio tra due ante (mm)" passo="0.5" valore={p.frame.gCen} onConferma={n => modifica(q => { q.frame.gCen = n ?? 0 })} />
          </div>
        </div>
      </details>
    </div>
  )
}
