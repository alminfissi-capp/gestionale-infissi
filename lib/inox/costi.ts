// Prezzo di una vetrina inox come i rilievi FP: materiali dal motore inox, manodopera dai minuti
// scritti a mano per fase, poi la formula di FP PRO (prezzoComeFp). Puro, senza Supabase.
// La stima della manodopera del motore (giunti, cordoni...) e' solo un aiuto: non entra qui.
import { InoxEngine as E, type CalcInox, type ProgettoInox } from '@/lib/inox/motore'
import { prezzoComeFp } from '@/lib/fppro/calcolo/prezzo'
import type { OreVoce, PercentualiCalcolo, ProfiloCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { CalcoloVoce, RigaMateriale } from '@/lib/fppro/calcolo/voce'
import type { MinutiFasi } from '@/types/inox'

export const FASI_MINUTI: (keyof OreVoce)[] = ['taglio', 'lavorazione', 'montaggio', 'assemblaggio', 'posa']

const minuto = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0)

export function oreDaiMinuti(minuti: Partial<MinutiFasi> | null | undefined): OreVoce {
  return Object.fromEntries(FASI_MINUTI.map(f => [f, minuto(minuti?.[f]) / 60])) as unknown as OreVoce
}

export function profiloConPercentuali(base: ProfiloCalcolo, percentuali: PercentualiCalcolo | null | undefined): ProfiloCalcolo {
  const p = { ...base }
  for (const [k, v] of Object.entries(percentuali ?? {})) {
    if (typeof v === 'number' && Number.isFinite(v)) (p as Record<string, number>)[k] = v
  }
  return p
}

function righeMateriali(c: CalcInox): RigaMateriale[] {
  const { ktag } = E.util
  const righe: RigaMateriale[] = [
    ...c.prof.map(x => ({ gruppo: 'profili' as const, codice: ktag(x.k, x.f), descrizione: `Tubo ${ktag(x.k, x.f)}`, quantita: x.m, unita: 'm', costo: x.cost })),
    ...c.glass.list.map(g => ({ gruppo: 'vetri' as const, codice: g.type, descrizione: `Vetro ${g.type} ${Math.round(g.w)}×${Math.round(g.h)} (${g.kind === 'A' ? 'anta' : 'fisso'})`, quantita: g.a * g.q, unita: 'm²', costo: g.cost })),
    { gruppo: 'accessori', codice: 'GUARNIZIONE', descrizione: 'Guarnizione vetri', quantita: c.gask.m, unita: 'm', costo: c.gask.cost },
    ...c.acc.map(a => ({ gruppo: 'accessori' as const, codice: a.c, descrizione: a.d, quantita: a.qt, unita: 'pz', costo: a.tot })),
  ]
  return righe.filter(r => r.costo > 0 || r.quantita > 0)
}

export function calcolaVetrina(progetto: unknown, minuti: Partial<MinutiFasi> | null | undefined, profilo: ProfiloCalcolo): {
  calc: CalcInox
  voce: CalcoloVoce
  stima: CalcInox['stima']
} {
  const p = E.migrate(progetto)
  const calc = E.calc(p)
  const ore = oreDaiMinuti(minuti)
  const voce: CalcoloVoce = {
    materiali: calc.mat,
    righe: righeMateriali(calc),
    ore,
    prezzo: prezzoComeFp(calc.mat, ore, profilo, 0),
    peso: calc.kgProf,
    avvisi: calc.warn,
    profilo,
  }
  return { calc, voce, stima: calc.stima }
}

const NOMI_CELLA = { F: 'fisso', A: 'porta 1 anta', AA: 'porta 2 ante' } as const

/** "fisso + porta 2 ante + fisso": riquadri da sinistra a destra, ognuno dall'alto */
export function descrizioneSchema(progetto: ProgettoInox): string {
  return progetto.frame.cols.flatMap(c => c.rows.map(r => NOMI_CELLA[r.type] ?? 'fisso')).join(' + ')
}

export function tipologiaRiga(progetto: ProgettoInox, materiale: 'inox' | 'ferro' = 'inox'): string {
  return `${materiale === 'ferro' ? 'Vetrina in ferro' : 'Vetrina inox'} ${descrizioneSchema(progetto)} ${Math.round(progetto.frame.L)}x${Math.round(progetto.frame.H)}`
}

/** Barre intere per codice profilo ("40x40x2.S", come le righe dei materiali), sommate su una o piu' vetrine: per RiepilogoCosti */
export function barreVetrina(...calcoli: CalcInox[]): { codice: string; barre: number }[] {
  const m = new Map<string, number>()
  for (const c of calcoli) for (const o of c.prof) { const k = E.util.ktag(o.k, o.f); m.set(k, (m.get(k) ?? 0) + o.bars.length) }
  return [...m].map(([codice, barre]) => ({ codice, barre }))
}

/** Prezzo unitario della riga del preventivo, al centesimo: lo stesso a video e nel trasferimento */
export function prezzoUnitarioRiga(imponibile: number): number {
  return Math.round(imponibile * 100) / 100
}
