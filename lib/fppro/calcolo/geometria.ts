// Pezzi (profili con lunghezza) e campi (vetri/pannelli) di una struttura alle misure
// del rilievo. Stima per il preventivo: le misure esatte di produzione sono di FP PRO.
// Lunghezze sui bordi esterni della zona occupata (taglio a 45°): FP PRO aggiunge a volte
// qualche centimetro per le alette dei profili, che raramente cambia il numero di barre.
import type { SezioneProfilo } from '../dxf-sezione'
import { aperturaAnta, type AperturaAnta, type GiuntoPezzo, type NodoStruttura, type PezzoStruttura } from '../strutture-xml'

/** Codice del profilo dal percorso del DXF (come codiceDaDxf di voce.ts, che importa da qui) */
const codiceDxf = (dxf: string) => dxf.slice(Math.max(dxf.lastIndexOf('\\'), dxf.lastIndexOf('/')) + 1).replace(/\.dxf$/i, '')

export interface PezzoCalcolo { dxf: string; tipo: number; lunghezza: number }
export interface CampoCalcolo {
  codiceNodo: string; tipo: 'vetro' | 'pannello'; dxf: string; l: number; h: number
  /** Zona visibile del riempimento in mm (y dal basso): serve al disegno della voce */
  zona: { x0: number; y0: number; x1: number; y1: number }
}
/** Larghezze in vista (mm) usate per ridurre le zone interne */
export interface Larghezze {
  telaio: number
  anta: number
  divisione: number
  fermavetro: number
  zoccolo: number
  /** Sovrapposizione tra due ante scorrevoli vicine (170-26G: 2 x 946 su una luce di 1807) */
  sormonto: number
  /** Ante scorrevoli piu' alte della luce: entrano nelle guide del telaio (170-26G: 2274 su 2257) */
  incassoScorrevole: number
  /**
   * Il vetro entra nella cava del profilo oltre la luce in vista, per lato
   * (170-26G: 814 x 2142 su una luce di 790 x 2118; SLIDE 60: 844 x 1052 su 818 x 1027)
   */
  incastroVetro: number
}

export const LARGHEZZE_PREDEFINITE: Larghezze = {
  telaio: 50, anta: 55, divisione: 50, fermavetro: 20, zoccolo: 100, sormonto: 85, incassoScorrevole: 17, incastroVetro: 12.5,
}

interface Zona { x0: number; y0: number; x1: number; y1: number }
/** Zona di un nodo: misure (per le regole dei kit) e posizione (mm, y dal basso) */
export interface ZonaNodo { L: number; H: number; zona: Zona }
const larg = (z: Zona) => z.x1 - z.x0
const alt = (z: Zona) => z.y1 - z.y0
/** Riporti centrali e simili: corrono per tutta l'altezza della zona delle ante */
const RIPORTI = new Set([8150, 8210, 8240, 8250])

const LATI = ['sinistra', 'alto', 'destra', 'basso'] as const
export type Lato = (typeof LATI)[number]

/** Lato di ogni pezzo di telaio (8050) del nodo: da FP_IRD se c'e', altrimenti nell'ordine di FP PRO. */
export function latiTelaio(n: Pick<NodoStruttura, 'lati'>, telai: unknown[]): Lato[] {
  return latiDeiPezzi(n, telai.slice(0, 4)) ?? LATI.slice(0, Math.min(4, telai.length))
}
const verticale = (l: Lato) => l === 'sinistra' || l === 'destra'

/**
 * Lato di ciascun pezzo da FP_IRD (lati occupati del nodo): un pezzo per lato segnato, in ordine.
 * Telai e guide di un solo lato (monovia: soglia in basso, telaio in alto) altrimenti finivano tutti
 * a sinistra. Null se la struttura non ha i lati (letta prima) o i pezzi non tornano coi lati.
 */
export function latiDeiPezzi(n: Pick<NodoStruttura, 'lati'>, pezzi: unknown[]): Lato[] | null {
  if (!n.lati || pezzi.length === 0) return null
  const segnati = LATI.filter((_, i) => n.lati![i])
  return segnati.length === pezzi.length ? segnati : null
}

/**
 * Divisione senza profilo (nodo 8010, "divisione virtuale" di FP PRO): taglia la zona come un
 * montante o un traverso ma non ha larghezza. Il verso si legge dai figli: stanno ai due lati
 * dell'asse (x o y). Null se non si capisce: allora la zona passa intera, come prima.
 */
export function versoDivisione(n: Pick<NodoStruttura, 'x' | 'y' | 'figli'>): 'v' | 'h' | null {
  const aiDueLati = (asse: number | null, pos: (f: NodoStruttura) => number | null) =>
    asse !== null && n.figli.some(f => (pos(f) ?? asse) < asse) && n.figli.some(f => (pos(f) ?? asse) > asse)
  if (aiDueLati(n.x, f => f.x)) return 'v'
  if (aiDueLati(n.y, f => f.y)) return 'h'
  return null
}

/**
 * Larghezze delle ante: quelle con SashDim > 0 sono fisse (come in FP PRO), le altre si
 * dividono in parti uguali quello che resta. Se le fisse non ci stanno, tutte uguali.
 */
export function larghezzeAnte(totale: number, k: number, ante: Record<string, string>[]): number[] {
  const fisse = Array.from({ length: k }, (_, i) => {
    const v = Number(ante[i]?.SashDim)
    return Number.isFinite(v) && v > 0 ? v : null
  })
  const somma = fisse.reduce<number>((s, v) => s + (v ?? 0), 0)
  const libere = fisse.filter(v => v === null).length
  if (somma >= totale || (libere === 0 && somma !== totale)) return Array(k).fill(totale / k)
  return fisse.map(v => v ?? (totale - somma) / libere)
}

/** Spessore del telaio letto dai poligoni dell'anteprima: pezzo verticale appoggiato al bordo sinistro. */
export function larghezzeDaPoligoni(poligoni: number[][]): Larghezze {
  for (const p of poligoni) {
    const xs = p.filter((_, i) => i % 2 === 0)
    const ys = p.filter((_, i) => i % 2 === 1)
    const w = Math.max(...xs) - Math.min(...xs)
    const h = Math.max(...ys) - Math.min(...ys)
    if (Math.min(...xs) === 0 && h > w * 5 && w > 10 && w < 200) return { ...LARGHEZZE_PREDEFINITE, telaio: w }
  }
  return { ...LARGHEZZE_PREDEFINITE }
}

/** Un'anta con la sua posizione (mm, y dal basso): per i simboli di apertura del disegno. */
export interface AntaGeometria {
  nodo: number
  /** 8610 battente, 8620 scorrevole */
  tipo: number
  indice: number
  /** Ante nel nodo */
  ante: number
  /** Anta principale per FP PRO (MainSashIndex) */
  principale: number
  /** Cerniere di lato (battente) o orizzontali (vasistas in basso, a sporgere in alto) */
  apertura: AperturaAnta
  /** Scorrevole su un binario solo (monovia): le ante si aprono verso i lati */
  unBinario?: boolean
  zona: { x0: number; x1: number; y0: number; y1: number }
}

/**
 * Sezione per la trasmittanza: la linea di profili fra un riempimento e il bordo esterno, o fra due
 * riempimenti attraverso una divisione (anta + riporto + anta, montante...). Codici dall'esterno
 * verso il riempimento (come FP PRO li salva: telaio, anta), o da un riempimento all'altro.
 * Regola DEDOTTA dalle posizioni di FP PRO (termotrasmposizionesezione): da confermare sul banco.
 */
export interface BordoSezione {
  codici: string[]; lunghezza: number; larghezza: number; binario: number
  /** Lati dei riempimenti (indice in campi) da cui nasce la sezione: due se attraversa una divisione */
  lati: { campo: number; lato: Lato }[]
}

/** Profili attraversati da un lato della zona verso l'esterno (o fino a una divisione). */
interface Catena {
  codici: string[]
  viste: number[]
  /** La catena parte da una divisione (n profili della divisione in testa) dalla parte 0 o 1 */
  divisione: { id: string; parte: 0 | 1; n: number } | null
  binario: number
}
type Catene = Record<Lato, Catena>
const CATENA_VUOTA: Catena = { codici: [], viste: [], divisione: null, binario: 0 }
interface SemiBordo { catena: Catena; da: number; a: number; campo: number; lato: Lato }

/**
 * Binario dell'anta scorrevole i di k (da sinistra): la prima sul 3, l'ultima sull'1, le altre sul 2.
 * Come FP PRO in 105-2024: voce 10 (TOPSLIDE160, UP9009 a sinistra sul 3, UP9024 a destra sull'1) e
 * voce 11 (SLIDE106, TT1606B sul 3, TT1606C sull'1). Prima era il contrario, dedotto e mai verificato.
 */
function binarioAnta(i: number, k: number): number {
  if (k <= 1) return 0
  if (i === 0) return 3
  return i === k - 1 ? 1 : 2
}

export function pezziECampi(
  albero: NodoStruttura[],
  misure: { L: number; H: number; L0: number; H0: number; quote: Record<string, number> },
  larghezze: Larghezze,
  /** Misure vere del profilo di un pezzo (dal suo DXF); senza, valgono le larghezze predefinite */
  sezione: (dxf: string) => SezioneProfilo | null = () => null,
): {
  pezzi: PezzoCalcolo[]; campi: CampoCalcolo[]; zone: Record<number, ZonaNodo>; ante: AntaGeometria[]
  /** Sezioni per la trasmittanza (lib/fppro/trasmittanza/aree.ts) */
  bordi: BordoSezione[]
  /** Profili di cui non si sa il lato (soglie, nodi sconosciuti): la trasmittanza si blocca */
  bordiNonCollocati: string[]
  /**
   * Per ogni nodo, i profili che delimitano la sua zona su ogni lato, dall'esterno verso il nodo
   * (telaio, poi i profili della divisione): le chiavi degli accostamenti per coppia (coppie.ts).
   */
  catene: Record<number, Record<Lato, { codici: string[]; divisione: number }>>
} {
  const pezzi: PezzoCalcolo[] = []
  // Misure della zona di ogni nodo: le regole dei kit (L, H, perimetro) si misurano sul nodo.
  const zone: Record<number, ZonaNodo> = {}
  const campi: CampoCalcolo[] = []
  const anteTrovate: AntaGeometria[] = []
  const aggiungi = (dxf: string, tipo: number, lunghezza: number) => {
    if (lunghezza > 0) pezzi.push({ dxf, tipo, lunghezza: Math.round(lunghezza * 10) / 10 })
  }
  const vista = (p: PezzoStruttura | undefined, predefinita: number) => (p ? sezione(p.dxf)?.vista : undefined) ?? predefinita
  const aletta = (p: PezzoStruttura) => sezione(p.dxf)?.aletta ?? 0
  const scalaX = misure.L0 > 0 ? misure.L / misure.L0 : 1
  const scalaY = misure.H0 > 0 ? misure.H / misure.H0 : 1
  // Sezioni per la trasmittanza: non cambiano pezzi, campi e zone.
  const semi: SemiBordo[] = []
  const nonCollocati: string[] = []
  const catene: Record<number, Record<Lato, { codici: string[]; divisione: number }>> = {}
  const conPezzo = (c: Catena, p: PezzoStruttura): Catena =>
    ({ ...c, codici: [...c.codici, codiceDxf(p.dxf)], viste: [...c.viste, sezione(p.dxf)?.vista ?? 0] })
  const daDivisione = (id: string, parte: 0 | 1, profiliDivisione: PezzoStruttura[], binario: number): Catena =>
    profiliDivisione.reduce(conPezzo, { ...CATENA_VUOTA, divisione: { id, parte, n: profiliDivisione.length }, binario })

  const visita = (n: NodoStruttura, z: Zona, inFermavetro: boolean, cat: Catene) => {
    if (larg(z) <= 0 || alt(z) <= 0) return
    zone[n.codice] = { L: larg(z), H: alt(z), zona: { ...z } }
    catene[n.codice] = Object.fromEntries(LATI.map(l => [l, { codici: [...cat[l].codici], divisione: cat[l].divisione?.n ?? 0 }])) as Record<Lato, { codici: string[]; divisione: number }>
    const riempimento = n.pezzi.find(p => p.tipo === 8510 || p.tipo === 8500)
    // Nodo riempimento (8650) che porta insieme fermavetri e vetro (TOPSLIDE): il vetro sta dentro
    // i fermavetri come in un nodo fermavetro (101-26G voce 3: 2026 x 2170 come FP PRO, non 2055 x 2210).
    const fermavetriNelNodo = n.tipo === 8650 && n.pezzi.some(p => p.tipo === 8180 || p.tipo === 8270)
    if (fermavetriNelNodo) inFermavetro = true
    if (riempimento) {
      // Bordo tolto per lato: il fermavetro copre, la cava allarga (172-26G: 733 su una zona di 747).
      // Con l'accostamento di FP PRO il vetro e' piu' piccolo della zona di quanto FP PRO l'ha disegnato.
      const r = (inFermavetro ? larghezze.fermavetro : 0) - larghezze.incastroVetro
      const acc = n.accostamento?.riempimento
      const l = acc ? larg(z) - acc.l : larg(z) - 2 * r
      const h = acc ? alt(z) - acc.h : alt(z) - 2 * r
      if (l > 0 && h > 0) {
        campi.push({ codiceNodo: String(n.codice), tipo: riempimento.tipo === 8510 ? 'vetro' : 'pannello', dxf: riempimento.dxf, l, h, zona: { ...z } })
        const campo = campi.length - 1
        semi.push(
          { catena: cat.sinistra, da: z.y0, a: z.y1, campo, lato: 'sinistra' }, { catena: cat.destra, da: z.y0, a: z.y1, campo, lato: 'destra' },
          { catena: cat.alto, da: z.x0, a: z.x1, campo, lato: 'alto' }, { catena: cat.basso, da: z.x0, a: z.x1, campo, lato: 'basso' },
        )
      }
    }
    const profili = n.pezzi.filter(p => p.tipo !== 8510 && p.tipo !== 8500)

    if (n.tipo === 8600) {
      // Pezzi del telaio nell'ordine sinistra, alto, destra, basso (un telaio a 3 lati non ha il basso).
      const telai = profili.filter(p => p.tipo === 8050)
      // Lati da FP_IRD se ci sono (telaio di un lato solo: soglia monovia in basso), altrimenti in ordine.
      const latiTelai = latiTelaio(n, telai)
      const lato = (nome: Lato) => telai[latiTelai.indexOf(nome)]
      const spessore = (nome: Lato) => (lato(nome) ? vista(lato(nome), larghezze.telaio) : 0)
      // Giunto dritto (FP PRO tipo 2) contro un altro pezzo di questo telaio: il pezzo sta fra i due
      // e si accorcia della loro vista (monoblocco ES40, 117-26G: traversi ES4311 2320 - 2 x 70,5 = 2179).
      // Contro un pezzo fuori dal telaio (il cassonetto) no: la zona e' gia' ridotta.
      const codiciTelaio = new Set(telai.slice(0, 4).map(p => codiceDxf(p.dxf)))
      const dritto = (g: GiuntoPezzo | null | undefined, proprio: string) =>
        g?.tipo === 2 && (g.profili ?? []).some(c => c !== proprio && codiciTelaio.has(c))
      telai.slice(0, 4).forEach((p, i) => {
        const vert = verticale(latiTelai[i])
        const [primo, secondo] = vert ? (['alto', 'basso'] as const) : (['sinistra', 'destra'] as const)
        const sx = dritto(p.giunti?.sx, codiceDxf(p.dxf))
        const dx = dritto(p.giunti?.dx, codiceDxf(p.dxf))
        const base = vert ? alt(z) : larg(z)
        // L'aletta dei telai a Z sporge oltre la misura esterna: il taglio a 45 e' piu' lungo (TT8002: 2350 + 2 x 22).
        // Solo alle estremita' a 45: dritte o libere (montante del monoblocco sotto il cassonetto) no.
        // Strutture lette prima delle giunzioni: aletta su entrambe, come prima.
        const conAletta = (g: GiuntoPezzo | null | undefined) => (!p.giunti || g?.tipo === 4 ? aletta(p) : 0)
        const lunghezza = base - (sx ? spessore(primo) : 0) - (dx ? spessore(secondo) : 0)
          + (sx ? 0 : conAletta(p.giunti?.sx)) + (dx ? 0 : conAletta(p.giunti?.dx))
        aggiungi(p.dxf, p.tipo, lunghezza)
      })
      const dentro: Zona = {
        x0: z.x0 + spessore('sinistra'), x1: z.x1 - spessore('destra'),
        y0: z.y0 + spessore('basso'), y1: z.y1 - spessore('alto'),
      }
      profili.filter(p => p.tipo !== 8050).forEach(p => {
        aggiungi(p.dxf, p.tipo, larg(dentro))
        nonCollocati.push(codiceDxf(p.dxf))
      })
      const catTelaio = Object.fromEntries(LATI.map(l => [l, lato(l) ? conPezzo(cat[l], lato(l)) : cat[l]])) as Catene
      n.figli.forEach(f => visita(f, dentro, false, catTelaio))
      return
    }

    const verso = n.tipo === 8070 && n.y !== null ? 'h' : n.tipo === 8060 && n.x !== null ? 'v' : n.tipo === 8010 ? versoDivisione(n) : null
    if (verso) {
      // Traverso (8070), montante (8060) o divisione senza profilo (8010): divide la zona in due all'asse.
      const traverso = verso === 'h'
      const nominale = traverso ? n.y! : n.x!
      const asse = misure.quote[String(n.codice)] ?? nominale * (traverso ? scalaY : scalaX)
      const conProfilo = profili.filter(p => p.dxf)
      conProfilo.forEach(p => aggiungi(p.dxf, p.tipo, traverso ? larg(z) : alt(z)))
      const mezza = conProfilo.length > 0 ? vista(conProfilo[0], larghezze.divisione) / 2 : 0
      for (const f of n.figli) {
        const pos = traverso ? f.y : f.x
        const primaParte = pos !== null && pos < nominale
        const parte: Zona = traverso
          ? (primaParte ? { ...z, y1: Math.min(z.y1, asse - mezza) } : { ...z, y0: Math.max(z.y0, asse + mezza) })
          : (primaParte ? { ...z, x1: Math.min(z.x1, asse - mezza) } : { ...z, x0: Math.max(z.x0, asse + mezza) })
        const latoDivisione: Lato = traverso ? (primaParte ? 'alto' : 'basso') : (primaParte ? 'destra' : 'sinistra')
        const catDiv: Catene = { ...cat }
        catDiv[latoDivisione] = daDivisione(`d${n.codice}`, primaParte ? 0 : 1, conProfilo, 0)
        visita(f, parte, false, catDiv)
      }
      return
    }

    if (n.tipo === 8610 || n.tipo === 8620) {
      // Battente o scorrevole con n ante uguali affiancate.
      const k = Math.max(1, n.elementi)
      // Le ante scorrevoli si sovrappongono: insieme sono piu' larghe della luce. Su un binario solo
      // (monovia, SliderNumBinary 1) no: si aprono ai due lati e si toccano al centro.
      const unBinario = n.macro?.SliderNumBinary === '1'
      const sormonto = n.tipo === 8620 && !unBinario ? larghezze.sormonto : 0
      const incasso = n.tipo === 8620 ? larghezze.incassoScorrevole / 2 : 0
      const ante: Zona[] = []
      const acc = n.accostamento?.ante
      if (acc) {
        // Ante accostate come le ha disegnate FP PRO: bordi dalla zona e fuga fra le ante (PLANET62UPCVI 11-2026G: 11,5 e 40,1).
        let x = z.x0 + acc.sx
        for (const w of larghezzeAnte(larg(z) - acc.sx - acc.dx - (k - 1) * acc.fuga, k, n.ante)) {
          ante.push({ x0: x, x1: x + w, y0: z.y0 + acc.basso, y1: z.y1 - acc.alto })
          x += w + acc.fuga
        }
      } else {
        let x = z.x0
        for (const w of larghezzeAnte(larg(z) + (k - 1) * sormonto, k, n.ante)) {
          ante.push({ x0: x, x1: x + w, y0: z.y0 - incasso, y1: z.y1 + incasso })
          x += w - sormonto
        }
      }
      const principale = Number(n.macro?.MainSashIndex ?? 0)
      const apertura = n.tipo === 8610 ? aperturaAnta(n) : 'battente'
      ante.forEach((zona, indice) => anteTrovate.push({
        nodo: n.codice, tipo: n.tipo, indice, ante: k, principale: Number.isFinite(principale) ? principale : 0, apertura, zona,
        ...(n.tipo === 8620 && unBinario ? { unBinario: true } : {}),
      }))
      for (let i = 0; i < k; i++) {
        profili.filter(p => !RIPORTI.has(p.tipo) && p.indice === i)
          .forEach((p, j) => aggiungi(p.dxf, p.tipo, j % 2 === 0 ? alt(ante[i]) : larg(ante[i])))
      }
      profili.filter(p => RIPORTI.has(p.tipo)).forEach(p => aggiungi(p.dxf, p.tipo, alt(z) + 2 * incasso))
      // Sezioni: fra due ante vicine la "divisione" e' il riporto (se c'e'); i pezzi di ogni anta
      // nell'ordine sinistra, alto, destra, basso (3 pezzi: senza il basso, sopra lo zoccolo). DEDOTTO.
      const riporti = profili.filter(p => RIPORTI.has(p.tipo))
      const catAnta = (i: number): Catene => {
        const bin = n.tipo === 8620 && !unBinario ? binarioAnta(i, k) : cat.sinistra.binario
        const rip = (j: number) => riporti.filter(p => p.indice === j || p.indice === j + 1)
        const c: Catene = {
          sinistra: i === 0 ? cat.sinistra : daDivisione(`a${n.codice}:${i - 1}`, 1, rip(i - 1), 0),
          destra: i === k - 1 ? cat.destra : daDivisione(`a${n.codice}:${i}`, 0, rip(i), 0),
          alto: cat.alto, basso: cat.basso,
        }
        for (const l of LATI) c[l] = { ...c[l], binario: bin }
        const propri = profili.filter(p => !RIPORTI.has(p.tipo) && p.indice === i)
        const lati: readonly Lato[] = propri.length === 3 ? ['sinistra', 'alto', 'destra'] : LATI
        propri.forEach((p, j) => {
          if (j < lati.length && propri.length >= 3) c[lati[j]] = conPezzo(c[lati[j]], p)
          else nonCollocati.push(codiceDxf(p.dxf))
        })
        return c
      }
      n.figli.forEach((f, i) => {
        const indice = Math.min(i, k - 1)
        const a = ante[indice]
        const w = vista(profili.find(p => !RIPORTI.has(p.tipo) && p.indice === indice), larghezze.anta)
        visita(f, { x0: a.x0 + w, x1: a.x1 - w, y0: a.y0 + w, y1: a.y1 - w }, false, catAnta(indice))
      })
      return
    }

    if (n.tipo === 8180 || n.tipo === 8270 || fermavetriNelNodo) {
      // Fermavetro / fermapannello: 4 pezzi intorno al campo.
      profili.forEach((p, j) => aggiungi(p.dxf, p.tipo, j % 2 === 0 ? alt(z) : larg(z)))
      // Fermavetri: non entrano nelle sezioni della trasmittanza (FP PRO: telaio + anta).
      n.figli.forEach(f => visita(f, z, true, cat))
      return
    }

    if (n.tipo === 8110 && n.y !== null && n.figli.some(f => f.y !== null && f.y < n.y!) && n.figli.some(f => f.y !== null && f.y > n.y!)) {
      // Fascia con riempimenti sopra e sotto: divide la zona come un traverso.
      const asse = misure.quote[String(n.codice)] ?? n.y * scalaY
      profili.forEach(p => aggiungi(p.dxf, p.tipo, larg(z)))
      const mezza = vista(profili[0], larghezze.divisione) / 2
      for (const f of n.figli) {
        const sotto = f.y !== null && f.y < n.y
        const catDiv: Catene = { ...cat }
        catDiv[sotto ? 'alto' : 'basso'] = daDivisione(`f${n.codice}`, sotto ? 0 : 1, profili, 0)
        visita(f, sotto ? { ...z, y1: Math.min(z.y1, asse - mezza) } : { ...z, y0: Math.max(z.y0, asse + mezza) }, false, catDiv)
      }
      return
    }

    if (n.tipo === 8120) {
      // Zoccolo: in basso, sotto ai riempimenti.
      profili.forEach(p => aggiungi(p.dxf, p.tipo, larg(z)))
      const catZoccolo = { ...cat, basso: profili.reduce(conPezzo, cat.basso) }
      n.figli.forEach(f => visita(f, { ...z, y0: Math.min(z.y1, z.y0 + vista(profili[0], larghezze.zoccolo)) }, inFermavetro, catZoccolo))
      return
    }

    if (n.tipo === 8290) {
      // Monoblocco: il cassonetto sta in alto e il telaio dentro perde la sua vista
      // (117-26G, 142-26G, 80-2026G: montanti = H - 319, vista di AS4865A 318,6).
      profili.forEach(p => aggiungi(p.dxf, p.tipo, larg(z)))
      const cassonetto = profili.length > 0 ? vista(profili[0], 0) : 0
      profili.forEach(p => nonCollocati.push(codiceDxf(p.dxf)))
      n.figli.forEach(f => visita(f, { ...z, y1: Math.max(z.y0, z.y1 - cassonetto) }, inFermavetro, cat))
      return
    }

    if (n.tipo === 8230) {
      // Bilico: due riporti a U su facce opposte (8250 e 8240, 3 pezzi ciascuno) fra telaio e anta.
      // Nella sezione: 8250 a sinistra, 8240 a destra; alto e basso col primo (lati DEDOTTI dal JOB di
      // 105-2024 voce 12: la trasmittanza li usa solo se gli incroci hanno lo stesso Uf, aree.ts).
      // Non tolgono vista: le misure del vetro di FP tornano esatte senza.
      const a = profili.find(p => p.tipo === 8250)
      const b = profili.find(p => p.tipo === 8240)
      profili.forEach(p => aggiungi(p.dxf, p.tipo, larg(z)))
      const catBilico = { ...cat }
      if (a) { catBilico.sinistra = conPezzo(cat.sinistra, a); catBilico.alto = conPezzo(cat.alto, a); catBilico.basso = conPezzo(cat.basso, a) }
      if (b) catBilico.destra = conPezzo(cat.destra, b)
      for (const p of profili) if (p.tipo !== 8250 && p.tipo !== 8240 && p.dxf) nonCollocati.push(codiceDxf(p.dxf))
      n.figli.forEach(f => visita(f, z, inFermavetro, catBilico))
      return
    }

    // Nodi con i lati scritti da FP PRO (compensatori, guide, jolly, telai interni e zoccoli): ogni pezzo
    // corre lungo il suo lato e toglie la sua vista alla zona dei figli (monovia: coprivite e guida in alto,
    // jolly ai lati). Banco 2026-12-06: vetri e accessori piu' vicini a FP PRO anche su PLANET e ES40.
    const latiProfili = latiDeiPezzi(n, profili)
    if (latiProfili) {
      const dentro = { ...z }
      const catLati = { ...cat }
      profili.forEach((p, i) => {
        const l = latiProfili[i]
        catLati[l] = conPezzo(catLati[l], p)
        aggiungi(p.dxf, p.tipo, verticale(l) ? alt(z) : larg(z))
        const v = vista(p, 0)
        if (l === 'sinistra') dentro.x0 += v
        else if (l === 'destra') dentro.x1 -= v
        else if (l === 'alto') dentro.y1 -= v
        else dentro.y0 += v
      })
      n.figli.forEach(f => visita(f, dentro, inFermavetro, catLati))
      return
    }

    // Fasce, soglie e nodi sconosciuti: pezzi lunghi quanto la zona.
    profili.forEach(p => {
      aggiungi(p.dxf, p.tipo, larg(z))
      if (p.dxf) nonCollocati.push(codiceDxf(p.dxf))
    })
    n.figli.forEach(f => visita(f, z, inFermavetro, cat))
  }

  const catEsterne: Catene = { sinistra: CATENA_VUOTA, alto: CATENA_VUOTA, destra: CATENA_VUOTA, basso: CATENA_VUOTA }
  albero.forEach(n => visita(n, { x0: 0, y0: 0, x1: misure.L, y1: misure.H }, false, catEsterne))
  return { pezzi, campi, zone, ante: anteTrovate, bordi: bordiDaSemi(semi), bordiNonCollocati: [...new Set(nonCollocati)], catene }
}

const somma = (v: number[]) => v.reduce((t, x) => t + x, 0)

/**
 * Sezioni dai lati dei riempimenti: verso il bordo esterno una per lato; attraverso una divisione
 * si uniscono i lati delle due parti che si fronteggiano (per il tratto in comune), una volta sola.
 */
function bordiDaSemi(semi: SemiBordo[]): BordoSezione[] {
  const bordi: BordoSezione[] = []
  const perDivisione = new Map<string, SemiBordo[]>()
  for (const s of semi) {
    if (s.catena.divisione) {
      const id = s.catena.divisione.id
      perDivisione.set(id, [...(perDivisione.get(id) ?? []), s])
    } else if (s.catena.codici.length > 0) {
      bordi.push({ codici: s.catena.codici, lunghezza: s.a - s.da, larghezza: somma(s.catena.viste), binario: s.catena.binario, lati: [{ campo: s.campo, lato: s.lato }] })
    }
  }
  for (const gruppo of perDivisione.values()) {
    const prima = gruppo.filter(s => s.catena.divisione!.parte === 0)
    const dopo = gruppo.filter(s => s.catena.divisione!.parte === 1)
    const accoppiati = new Set<SemiBordo>()
    for (const a of prima) {
      for (const b of dopo) {
        const comune = Math.min(a.a, b.a) - Math.max(a.da, b.da)
        if (comune <= 0) continue
        accoppiati.add(a).add(b)
        const nd = a.catena.divisione!.n
        const codici = [...[...a.catena.codici].reverse(), ...b.catena.codici.slice(nd)]
        if (codici.length === 0) continue
        bordi.push({
          codici, lunghezza: comune,
          larghezza: somma(a.catena.viste) + somma(b.catena.viste.slice(nd)),
          binario: a.catena.binario === b.catena.binario ? a.catena.binario : 0,
          lati: [{ campo: a.campo, lato: a.lato }, { campo: b.campo, lato: b.lato }],
        })
      }
    }
    // Lato di una divisione senza riempimento di fronte: la sua catena da sola.
    for (const s of gruppo) {
      if (accoppiati.has(s) || s.catena.codici.length === 0) continue
      bordi.push({ codici: [...s.catena.codici].reverse(), lunghezza: s.a - s.da, larghezza: somma(s.catena.viste), binario: s.catena.binario, lati: [{ campo: s.campo, lato: s.lato }] })
    }
  }
  return bordi
}
