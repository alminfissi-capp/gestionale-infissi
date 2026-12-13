// Tipi del motore inox (core.js resta JavaScript originale). Coprono solo cio' che WinStudio usa.

export type NodoId = 'TA' | 'TF' | 'MA' | 'MF' | 'AA'
export type Finitura = 'sat' | 'lucido' | 'grezzo' | 'nero' | 'zincato'
export type Ruolo = 'telaio' | 'anta' | 'fermavetro' | 'montante' | 'riporto'
export type TipoCella = 'F' | 'A' | 'AA'
export type ModoAccessorio = 'v' | 'a' | 'p' | 'd' | 'f'

export interface ProfiloItem {
  id: number; k: string; fin: Finitura; x: number; y: number; rot: 0 | 1; role: Ruolo; cut: '45' | '90'
  side?: 'SX' | 'DX'; ded?: number
}
export interface Accessorio { c: string; d: string; q: number; m: ModoAccessorio; p: number; q0?: number }
export interface RigaFrame { id: number; h: number | null; type: TipoCella; hinge?: 'SX' | 'DX'; split?: number | null; active?: 'SX' | 'DX' }
export interface ColonnaFrame { id: number; w: number | null; soglia: boolean; rows: RigaFrame[] }
export interface VetroProgetto { type: string; t: number; p: number }
export interface TaglioBarre { bar: number; kerf: number; trim: number; rem: number; full: number }
export interface PrezziProgetto { kg: Partial<Record<Finitura, number>>; gasket: number; over: Record<string, number> }

export interface ProgettoInox {
  schema: string; version: string; name: string; cliente: string; ditta: string; note: string
  frame: { L: number; H: number; gPav: number; gCen: number; cols: ColonnaFrame[] }
  nodes: {
    TA: { items: ProfiloItem[]; glass: { x: number; y: number } }
    TF: { items: ProfiloItem[]; glass: { x: number; y: number } }
    MA: { items: ProfiloItem[]; A: number }
    MF: { items: ProfiloItem[]; glass: { x: number; y: number } }
    AA: { items: ProfiloItem[] }
  }
  glass: { A: VetroProgetto; F: VetroProgetto }
  prices: PrezziProgetto
  cut: TaglioBarre
  acc: Accessorio[]
  lab: Record<string, number>
  quote: { ric: number; sc: number; iva: number }
  view: { tolMax: number }
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Anta extends Box { w: number; h: number; glass: Box }
export interface CellaLayout {
  id: number; type: TipoCella; box: Box; glass: Box; leaves: Anta[]
  sides: Record<'L' | 'R' | 'T' | 'B', string>
}
export interface Layout {
  cells: CellaLayout[]
  mullions: { botOpen?: boolean }[]
  transoms: { x0: number; x1: number }[]
  warn: string[]
}
export interface Pezzo { mark: string; k: string; f: Finitura; el: string; part: string; len: number; ang: string; q: number; refs?: unknown }
export interface Barra { cuts: Pezzo[]; free: number }
export interface Ottimizzazione { key: string; k: string; f: Finitura; bars: Barra[]; over: Pezzo[]; used: number; n: number }
export interface ProfiloCalc extends Ottimizzazione { p: number; m: number; cost: number; kg: number; scrap: number }
export interface VetroCalc { kind: 'A' | 'F'; w: number; h: number; type: string; t: number; a: number; kg: number; cost: number; q: number }
export interface AccessorioCalc extends Accessorio { qt: number; tot: number }

export interface CalcInox {
  layout: Layout
  P: Pezzo[]
  O: Ottimizzazione[]
  prof: ProfiloCalc[]
  glass: { list: VetroCalc[]; area: number; cost: number }
  gask: { m: number; cost: number }
  acc: AccessorioCalc[]
  cnt: { v: number; a: number; p: number; d: number; f: number }
  lab: [string, string, number][]
  hours: number; labC: number; mProf: number; mAcc: number; mat: number
  cost: number; sell: number; net: number; iva: number; tot: number
  pcs: number; kgProf: number; warn: string[]; bars: number; used: number
  /** Aggiunta WinStudio: aiuto per stimare i minuti (non entra nel prezzo) */
  stima: { pezzi: number; giunti: number; cordoneM: number }
}

export interface Rettangolo { x1: number; y1: number; x2: number; y2: number; it?: ProfiloItem; gen?: boolean; glass?: boolean; lab?: string; role?: Ruolo }
export interface Contatto { t: 'con' | 'int' | 'gap'; a: Rettangolo; b: Rettangolo; len?: number; g?: number }

export interface Catalogo { A: number; B: number; s: number; kg: number; sh: 'Q' | 'R' }

export interface MotoreInox {
  VERSION: string; SCHEMA: string
  CAT: Record<string, Catalogo>
  SIZES: { Q: { A: number; B: number; ths: number[] }[]; R: { A: number; B: number; ths: number[] }[] }
  GLASS: [string, number][]
  ROLES: Record<Ruolo, string>
  NODES: Record<NodoId, { name: string; roles: Ruolo[]; glass: 'A' | 'F'; help: string }>
  CELL_TYPES: Record<TipoCella, string>
  ACC_MODES: Record<ModoAccessorio, string>
  PRESETS: Record<string, { name: string; cols: unknown[] }>
  defaultProject(): ProgettoInox
  migrate(p: unknown): ProgettoInox
  params(p: ProgettoInox): Record<string, number>
  layout(p: ProgettoInox): Layout
  nodeRects(p: ProgettoInox, id: NodoId): Rettangolo[]
  contacts(rects: Rettangolo[], tolMax: number): Contatto[]
  gasket(p: ProgettoInox, id: NodoId): { up: number | null; dn: number | null }
  centerGlass(p: ProgettoInox, id: NodoId): boolean
  glassObj(p: ProgettoInox, id: NodoId): { x: number; y: number }
  pieces(p: ProgettoInox): Pezzo[]
  optimize(p: ProgettoInox, pieces: Pezzo[]): Ottimizzazione[]
  calc(p: ProgettoInox): CalcInox
  usedNodes(p: ProgettoInox): Record<NodoId, boolean>
  ops: {
    splitV(p: ProgettoInox, cellId: number): void
    splitH(p: ProgettoInox, cellId: number): void
    removeCol(p: ProgettoInox, cellId: number): boolean
    removeRow(p: ProgettoInox, cellId: number): boolean
    moveMullion(p: ProgettoInox, j: number, x: number): void
    moveTransom(p: ProgettoInox, j: number, k: number, y: number): void
    moveSplit(p: ProgettoInox, cellId: number, x: number): void
  }
  applyPreset(p: ProgettoInox, key: string): void
  findCell(p: ProgettoInox, id: number): { j: number; k: number; col: ColonnaFrame; row: RigaFrame } | null
  newId(p?: ProgettoInox): number
  allItems(p: ProgettoInox): ProfiloItem[]
  util: {
    dims(it: ProfiloItem): { w: number; h: number }
    pm(p: ProgettoInox, k: string, f: Finitura): number
    kname(k: string): string
    finName(f: Finitura): string
    ktag(k: string, f: Finitura): string
    esc(s: unknown): string
    f0(x: number): string
    f1(x: number): string
    eur(x: number): string
    r1(x: number): number
    r2(x: number): number
    clone<T>(o: T): T
    bounds(rs: Rettangolo[]): { x1: number; y1: number; x2: number; y2: number }
  }
  svg: {
    front(p: ProgettoInox, opts?: { edit?: 1; sel?: number | null; mini?: 1; print?: 1 }): string
    node(p: ProgettoInox, id: NodoId, opts?: { edit?: 1; sel?: number | null; print?: 1 }): string
  }
  html: { sheet(p: ProgettoInox): string; sheetBody(p: ProgettoInox): string; quote(p: ProgettoInox): string; quoteBody(p: ProgettoInox): string }
  text: { quote(p: ProgettoInox): string }
  csv: { cutList(p: ProgettoInox): string }
}

export declare const InoxEngine: MotoreInox
