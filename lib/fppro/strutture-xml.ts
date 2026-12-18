/**
 * Lettura delle strutture (.STR) di FP PRO.
 *
 * Lo usa il ponte (Node, senza build): NESSUN import. Il ponte passa qui l'oggetto
 * prodotto da `new XMLParser(OPZIONI_XML).parse(testo)` di fast-xml-parser.
 *
 * Codici tipo (tabella tipi_utilizzi di FP PRO): 8050 telaio, 8060 montante,
 * 8070 traverso, 8090 anta battente, 8100 anta scorrevole, 8180 fermavetro,
 * 8500 pannello, 8510 vetro; nodi "macro": 8600 telaio, 8610 battente,
 * 8620 scorrevole, 8650 riempimento; -1 = foglia vuota.
 */

const RIPETUTI = new Set([
  'FP_NODE', 'FP_PIECE', 'FP_FITTING', 'FP_KIT', 'FP_PRM', 'FP_PRM_VAR', 'FP_IRD',
  'FP_MACRO_SASH', 'FP_PREV_PIECE', 'FP_VERTEX', 'FP_PATH_VERTEX', 'FP_VAR',
])

export const OPZIONI_XML = {
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
  cdataPropName: '__cdata',
  isArray: (nome: string, _percorso: string, _foglia: boolean, attributo: boolean) =>
    !attributo && RIPETUTI.has(nome),
}

export interface PezzoStruttura {
  tipo: number
  dxf: string
  /** Cartella DXF in maiuscolo = nome della serie in FP PRO (es. AL_50PLU) */
  serie: string
  /** Anta a cui appartiene il pezzo nei nodi con piu' ante (ElementIndex) */
  indice: number
  /**
   * Giunzioni alle due estremita' (sx = LEFTUPPER, dx = RIGHTLOWER) con i filtri di fissaggio
   * scritti nella struttura. Assente nelle strutture lette prima della versione 8 del ponte.
   */
  giunti?: { sx: GiuntoPezzo | null; dx: GiuntoPezzo | null }
  /**
   * Posizione e misura del pezzo nel disegno di FP PRO (RealX/RealY/RealL/RealH, mm, y dal basso:
   * il pezzo occupa x..x+l, y-h..y). Ci sono solo nei file JOB delle commesse calcolate, non nelle .STR.
   */
  reale?: { x: number; y: number; l: number; h: number }
}

/**
 * Accostamento delle sezioni come l'ha disegnato FP PRO (l'operatore accosta i DXF con le tolleranze):
 * ricavato da una commessa calcolata con la stessa struttura (calcolo/accostamenti.ts), vale a qualsiasi misura.
 */
export interface AccostamentoNodo {
  /** Ante (8610/8620): distanza dei bordi esterni delle ante dai bordi della zona e fuga fra due ante (negativa = sormonto) */
  ante?: { sx: number; dx: number; alto: number; basso: number; fuga: number }
  /**
   * Riempimento: quanto il vetro/pannello e' piu' piccolo della zona, in larghezza e in altezza. vetro =
   * DXF del riempimento con cui e' stato misurato (quello della commessa, non il segnaposto della
   * struttura): la trasmittanza ne usa il NOD per risalire alla luce. Assente negli accostamenti letti prima.
   */
  riempimento?: { l: number; h: number; vetro?: string }
}

/** Estremita' di un pezzo: dove si unisce agli altri e con quali sistemi di giunzione (filtri) */
export interface GiuntoPezzo {
  /** Stesso angolo = stessa chiave (nodo padre + coordinate dell'angolo nella struttura) */
  chiave: string
  /** Angolo della giunzione in gradi (90 = squadra) */
  angolo: number
  /** Tipo di giunzione di FP PRO: 4 = angolo (taglio a 45), 2 = a T (montanti, traversi, soglie); 0 = sconosciuto */
  tipo?: number
  /** I due profili della giunzione come li ha scritti FP PRO (DXF1, DXF2: codici senza cartella) */
  profili?: [string, string]
  /** Filtri della tabella fissaggi di FP PRO (GUID); vuoto = nessuno scritto su questa estremita' */
  filtri: string[]
}

/** Condizione di validita' di una riga: misura di riferimento (codice FP PRO) dentro [min, max] */
export interface CondizioneRiga {
  dim: number
  min: number | null
  max: number | null
}

export interface AccessorioStruttura {
  codice: string
  descrizione: string
  serie: string
  /** 1 = a pezzo, 2/4 = a metro */
  tipo: number
  quantita: number
  dimRif: number
  dimCalcolo: number
  min: number | null
  max: number | null
  passo: number | null
  formula: string | null
  /** Accessori a passo: misura su cui distribuire (5 = formula) e formula */
  dimDistribuzione: number
  formulaDistribuzione: string | null
  opzionale: boolean
  confermato: boolean
  /** Mano a cui vale la riga: 0 = sempre, 1 = destra, 2 = sinistra (FP PRO: Apertura) */
  apertura?: number
  /** Seconda, terza e quarta condizione di FP PRO (la prima e' dimRif/min/max); limiti null = condizione senza fascia */
  altreCondizioni?: CondizioneRiga[]
  /** Condizioni alternative (FP PRO: CondParametric / condparam = 1): basta che ne valga una */
  condizioniAlternative?: boolean
  /** Quantita' massima (FP PRO: NMax / num_max) */
  numMax?: number | null
  /** Riga valida solo con questo valore del parametro del kit */
  parametro?: { codice: string; valore: string } | null
  /** Formula della lunghezza per gli accessori a metro e a metro quadro (FP PRO: LFormula / formulal) */
  formulaL?: string | null
  /** Formula dell'altezza per gli accessori a metro quadro (FP PRO: HFormula / formulah; tapparelle) */
  formulaH?: string | null
  /** Correzione in mm sulla lunghezza degli accessori a metro */
  corrMl?: number
  /** Gruppo di alternative di FP PRO dell'accessorio facoltativo (gruppoid) e suo tipo/nome: li mette il server per il telefono */
  gruppo?: number | null
  gruppoTipo?: number | null
  gruppoNome?: string | null
}

export interface KitStruttura {
  codice: string
  descrizione: string
  serie: string
  opzionale: boolean
  /** Per i kit opzionali: quello scelto nella struttura */
  confermato: boolean
  accessori: AccessorioStruttura[]
  /** Kit contato per ogni anta del nodo (FP PRO: CodiceMacro = 1, es. kit cerniere ES40) */
  perAnta?: boolean
  /**
   * Kit ripetuto per ogni anta scorrevole di un tipo (FP PRO: CodiceMacro = 3 "Ripeti per ogni anta
   * scorrevole" + TipoAnta): 2 = ante fisse, 3 = ante scorrevoli, 4 = ante alzanti scorrevoli.
   */
  tipoAnta?: number
  /** Moltiplicatore del kit (FP PRO: Multiply sul kit): tutte le sue righe valgono n volte. Assente = 1 */
  moltiplica?: number
  /**
   * Gruppo di alternative di FP PRO (gruppiopzkit, es. "SCELTA CERNIERA 2 A/R"): nello stesso
   * nodo se ne sceglie UNO. Lo aggiunge il server all'albero per il telefono (fp_kit.raggruppamentoid).
   */
  gruppo?: number | null
  /** Tipo del gruppo (0 scegli uno, 1 facoltativo, 2 piu' di uno) e nome della domanda (gruppiopzkit) */
  gruppoTipo?: number | null
  gruppoNome?: string | null
  /** Codici degli accessori del kit che hanno un prezzo per colore accessori (per il filtro dei colori) */
  codiciColore?: string[]
}

export interface NodoStruttura {
  tipo: number
  codice: number
  /** Numero di elementi (es. ante) del nodo */
  elementi: number
  x: number | null
  y: number | null
  prm: { nome: string; variabili: Record<string, number> }[]
  macro: Record<string, string> | null
  ante: Record<string, string>[]
  ird: string[]
  /**
   * Lati occupati dal nodo (sinistra, alto, destra, basso): FP_IRD Thickness > 0. Telai, guide e
   * compensatori di un solo lato (monovia, TOPSLIDE: soglia in basso, telaio in alto). Assente nelle
   * strutture lette prima di VERSIONE_LETTURA 13.
   */
  lati?: boolean[]
  /**
   * Gruppo di fermavetri del riempimento (PaneTableCode del nodo 8650): in FP PRO la tabella
   * combinazioniriempimenti dice per ogni spessore di vetro quale fermavetro usare. Assente prima di
   * VERSIONE_LETTURA 14.
   */
  gruppoRiempimento?: string
  pezzi: PezzoStruttura[]
  accessori: AccessorioStruttura[]
  kit: KitStruttura[]
  figli: NodoStruttura[]
  /** Codici degli accessori sciolti del nodo con un prezzo per colore (li mette il server per il telefono) */
  codiciColore?: string[]
  /** Accostamento delle sezioni di FP PRO (dalla commessa campione della struttura); assente = stima di WinStudio */
  accostamento?: AccostamentoNodo
}

/**
 * Come si apre un'anta battente (nodo 8610). FP PRO lo scrive nei parametri dell'anta:
 * _HTYPE 4 o 5 = cerniere orizzontali (vasistas); con OpeningType 2 (verso l'esterno)
 * le cerniere stanno in alto = anta a sporgere. Tutto il resto apre di lato.
 */
export type AperturaAnta = 'battente' | 'vasistas' | 'sporgere'

export function aperturaAnta(n: Pick<NodoStruttura, 'prm' | 'macro'>): AperturaAnta {
  const tipo = n.prm.map(p => p.variabili._HTYPE).find(v => v !== undefined)
  if (tipo !== 4 && tipo !== 5) return 'battente'
  return n.macro?.OpeningType === '2' ? 'sporgere' : 'vasistas'
}

/** Ore di lavoro della struttura (FP_TIMES), come le usa il preventivo di FP PRO */
export interface TempiStruttura {
  taglio: number
  lavorazione: number
  montaggio: number
  assemblaggio: number
  posa: number
}

export interface StrutturaLetta {
  codice: string | null
  descrizione: string | null
  lNominale: number | null
  hNominale: number | null
  serie: string[]
  albero: NodoStruttura[]
  /** Un poligono per pezzo, piatto: [x1, y1, x2, y2, ...] */
  poligoni: number[][]
  tempi: TempiStruttura
  immagineBase64: string | null
}

type Ogg = Record<string, unknown>

const ogg = (v: unknown): Ogg => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Ogg) : {})
const lista = (v: unknown): Ogg[] => (Array.isArray(v) ? v.map(ogg) : v === undefined || v === '' ? [] : [ogg(v)])
const testo = (v: unknown): string | null => {
  if (v === undefined || v === null) return null
  // Postgres rifiuta il carattere nullo (U+0000) in text e jsonb: uno solo bloccherebbe la sync.
  const s = String(v).replace(/\u0000/g, '').trim()
  return s === '' ? null : s
}
const num = (v: unknown): number | null => {
  const s = testo(v)
  if (s === null) return null
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const vero = (v: unknown): boolean => {
  const n = num(v)
  return n !== null && n !== 0
}
const tondo = (n: number) => Math.round(n * 10) / 10

function serieDaDxf(dxf: string): string {
  const i = dxf.indexOf('\\')
  return i > 0 ? dxf.slice(0, i).toUpperCase() : ''
}

function daBase64(b64: string): string | null {
  try {
    const bin = atob(b64.replace(/\s+/g, ''))
    const byte = Uint8Array.from(bin, c => c.charCodeAt(0))
    return testo(new TextDecoder('windows-1252').decode(byte))
  } catch {
    return null
  }
}

function attributi(o: Ogg): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(o)) if (typeof v === 'string') out[k] = v
  return out
}

/**
 * Estremita' di un pezzo: FP PRO scrive la giunzione (FP_PIECE_LEFTUPPER_* / _RIGHTLOWER_*) e i
 * filtri di fissaggio (FP_PIECE_FLTSX / FLTDX, uno per tag). Verificato su 974 voci (2026-11-15).
 */
function giunto(p: Ogg, estremo: 'LEFTUPPER' | 'RIGHTLOWER', lato: 'SX' | 'DX'): GiuntoPezzo | null {
  const valori = (v: unknown) => (Array.isArray(v) ? v : [v]).map(testo).filter((x): x is string => x !== null)
  const filtri = valori(p[`FP_PIECE_FLT${lato}`])
  const haGiunto = p[`FP_PIECE_${estremo}_TYPE`] !== undefined
  if (!haGiunto && filtri.length === 0) return null
  const parte = (nome: string) => testo(p[`FP_PIECE_${estremo}_${nome}`]) ?? ''
  const codice = (dxf: string) => dxf.slice(Math.max(dxf.lastIndexOf('\\'), dxf.lastIndexOf('/')) + 1).replace(/\.dxf$/i, '')
  return {
    chiave: haGiunto ? `${parte('FATHERNODECODE')}|${parte('XPER100')}|${parte('YPER100')}` : '',
    angolo: num(p[`FP_PIECE_${estremo}_ANGLE`]) ?? 90,
    filtri,
    ...(haGiunto ? { tipo: num(p[`FP_PIECE_${estremo}_TYPE`]) ?? 0, profili: [codice(parte('DXF1')), codice(parte('DXF2'))] as [string, string] } : {}),
  }
}

function accessorio(f: Ogg): AccessorioStruttura {
  return {
    codice: testo(f.Code) ?? '',
    descrizione: testo(f.Description) ?? '',
    serie: testo(f.Serie) ?? '',
    tipo: num(f.Type) ?? 1,
    quantita: num(f.Multiply) ?? 1,
    dimRif: num(f.RefDim) ?? 0,
    dimCalcolo: num(f.CalcDim) ?? 0,
    min: num(f.RMin),
    max: num(f.RMax),
    passo: num(f.Step),
    formula: testo(f.RFormula),
    dimDistribuzione: num(f.RefDimDist) ?? 0,
    formulaDistribuzione: testo(f.DistFormula),
    opzionale: vero(f.Optional),
    // Senza Confirmed: scelto se obbligatorio, non scelto se opzionale (come calcola FP PRO).
    confermato: f.Confirmed === undefined ? !vero(f.Optional) : vero(f.Confirmed),
    apertura: num(f.Apertura) ?? 0,
    // Nello STR i limiti della seconda/terza/quarta condizione sono in centesimi (RMin2x100).
    altreCondizioni: [2, 3, 4].flatMap(i => {
      const dim = num(f[`RefDim${i}`]) ?? 0
      if (dim === 0) return []
      const min = num(f[`RMin${i}x100`])
      const max = num(f[`RMax${i}x100`])
      return [{ dim, min: min === null ? null : min / 100, max: max === null ? null : max / 100 }]
    }),
    numMax: num(f.NMax),
    condizioniAlternative: vero(f.CondParametric),
    formulaL: testo(f.LFormula),
    formulaH: testo(f.HFormula),
  }
}

function nodo(n: Ogg): NodoStruttura {
  const macro = lista(n.FP_MACRO)[0]
  return {
    tipo: num(n.ElementType) ?? -1,
    codice: num(n.Code) ?? 0,
    elementi: num(n.ElementNumber) ?? 1,
    x: num(n.xinsert),
    y: num(n.yinsert),
    prm: lista(n.FP_PRM).map(p => ({
      nome: testo(p.Name) ?? '',
      variabili: Object.fromEntries(
        lista(p.FP_PRM_VAR).map(v => [testo(v.VarName) ?? '', num(v.VarValue) ?? 0]),
      ),
    })),
    macro: macro ? attributi(macro) : null,
    ante: macro ? lista(macro.FP_MACRO_SASH).map(attributi) : [],
    ird: lista(n.FP_IRD).map(i => testo(i.FileName) ?? ''),
    ...(lista(n.FP_IRD).length === 4 ? { lati: lista(n.FP_IRD).map(i => (num(i.Thickness) ?? 0) > 0) } : {}),
    ...(testo(n.PaneTableCode) ? { gruppoRiempimento: testo(n.PaneTableCode)!.toUpperCase() } : {}),
    pezzi: lista(n.FP_PIECE).map(p => {
      const dxf = testo(p.DXF) ?? ''
      const sx = giunto(p, 'LEFTUPPER', 'SX')
      const dx = giunto(p, 'RIGHTLOWER', 'DX')
      const l = num(p.RealL)
      const h = num(p.RealH)
      const reale = l !== null && h !== null ? { x: num(p.RealX) ?? 0, y: num(p.RealY) ?? 0, l, h } : null
      return {
        tipo: num(p.Type) ?? 0, dxf, serie: serieDaDxf(dxf), indice: num(p.ElementIndex) ?? 0,
        ...(sx || dx ? { giunti: { sx, dx } } : {}), ...(reale ? { reale } : {}),
      }
    }),
    accessori: lista(n.FP_FITTING).map(accessorio),
    kit: lista(n.FP_KIT).map(k => ({
      codice: testo(k.Code) ?? '',
      descrizione: testo(k.Description) ?? '',
      serie: testo(k.Serie) ?? '',
      opzionale: vero(k.Optional),
      confermato: k.Confirmed === undefined ? !vero(k.Optional) : vero(k.Confirmed),
      accessori: lista(k.FP_FITTING).map(accessorio),
      perAnta: num(k.CodiceMacro) === 1,
      ...(num(k.CodiceMacro) === 3 && (num(k.TipoAnta) ?? 0) > 0 ? { tipoAnta: num(k.TipoAnta)! } : {}),
      ...((num(k.Multiply) ?? 1) > 1 ? { moltiplica: num(k.Multiply)! } : {}),
    })),
    figli: lista(n.FP_NODE).map(nodo),
  }
}

function tuttiPezzi(nodi: NodoStruttura[]): PezzoStruttura[] {
  return nodi.flatMap(n => [...n.pezzi, ...tuttiPezzi(n.figli)])
}

/** Serie = cartelle DXF dei profili di telaio; in mancanza, delle ante; poi di qualunque profilo. */
function serieStruttura(albero: NodoStruttura[]): string[] {
  const pezzi = tuttiPezzi(albero)
  const esclusi = new Set(['', 'GLASSES', 'PANELS'])
  const da = (tipi: number[] | null) => [...new Set(
    pezzi.filter(p => (tipi === null || tipi.includes(p.tipo)) && !esclusi.has(p.serie)).map(p => p.serie),
  )]
  for (const tipi of [[8050], [8090, 8100], null]) {
    const s = da(tipi)
    if (s.length > 0) return s
  }
  return []
}

function ingombro(punti: number[][]): { l: number; h: number } | null {
  const xs = punti.flatMap(p => p.filter((_, i) => i % 2 === 0))
  const ys = punti.flatMap(p => p.filter((_, i) => i % 2 === 1))
  if (xs.length === 0) return null
  return { l: tondo(Math.max(...xs) - Math.min(...xs)), h: tondo(Math.max(...ys) - Math.min(...ys)) }
}

/**
 * FP PRO salva alcune posizioni dal lato opposto: x negativa = dal bordo destro, y negativa =
 * dal bordo alto (es. traverso -500 su 2300 = asse a 1800, come nei poligoni dell'anteprima;
 * verificato su 2272 divisioni del catalogo). Qui diventano tutte da sinistra e dal basso.
 */
export function posizioniDaOrigine(albero: NodoStruttura[], l: number, h: number): NodoStruttura[] {
  return albero.map(n => ({
    ...n,
    x: n.x !== null && n.x < 0 ? tondo(l + n.x) : n.x,
    y: n.y !== null && n.y < 0 ? tondo(h + n.y) : n.y,
    figli: posizioniDaOrigine(n.figli, l, h),
  }))
}

export function strutturaDaXml(doc: unknown): StrutturaLetta {
  const radice = ogg(doc).FP_TREE
  if (radice === undefined) throw new Error('Non e\' una struttura di FP PRO: manca FP_TREE')
  const t = ogg(radice)

  const alberoLetto = lista(t.FP_NODE).map(nodo)
  const anteprima = ogg(t.FP_PREVIEW)
  const poligoni = lista(anteprima.FP_PREV_PIECE)
    .map(p => lista(p.FP_VERTEX).flatMap(v => [tondo(num(v.x) ?? 0), tondo(num(v.y) ?? 0)]))
    .filter(p => p.length >= 6)

  // Misure nominali: variabili L/H del modello del telaio, altrimenti ingombro dell'anteprima.
  const modello = alberoLetto.flatMap(n => n.prm).find(p => p.variabili.L !== undefined && p.variabili.H !== undefined)
  const percorso = lista(anteprima.FP_PATH_VERTEX).map(v => [num(v.x) ?? 0, num(v.y) ?? 0])
  const misure = modello
    ? { l: modello.variabili.L, h: modello.variabili.H }
    : ingombro(percorso.length > 0 ? [percorso.flat()] : poligoni)

  const albero = misure ? posizioniDaOrigine(alberoLetto, misure.l, misure.h) : alberoLetto

  const t0 = ogg(anteprima.FP_TIMES)
  const tempi: TempiStruttura = {
    taglio: num(t0.CuttingTime) ?? 0,
    lavorazione: num(t0.MachiningTime) ?? 0,
    montaggio: num(t0.MountingTime) ?? 0,
    assemblaggio: num(t0.CompositionTime) ?? 0,
    posa: num(t0.PlacingTime) ?? 0,
  }

  const descrizione = ogg(t.FP_DESCRIPTION)
  const cdata = testo(descrizione.__cdata)

  return {
    codice: testo(t.NameStr),
    descrizione: cdata === null ? null : descrizione.DescrB64 !== undefined ? daBase64(cdata) : cdata,
    lNominale: misure?.l ?? null,
    hNominale: misure?.h ?? null,
    serie: serieStruttura(albero),
    albero,
    poligoni,
    tempi,
    immagineBase64: testo(ogg(t.picture).__cdata),
  }
}
