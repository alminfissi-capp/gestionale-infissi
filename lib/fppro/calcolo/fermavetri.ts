/**
 * Fermavetro secondo lo spessore del vetro, come FP PRO.
 *
 * Ogni nodo del riempimento (8650) porta il suo gruppo di fermavetri (PaneTableCode). La tabella
 * combinazioniriempimenti di FP PRO dice, per gruppo, spessore del vetro (mm interi) e spazio utile del
 * profilo che tiene il vetro (PANE_WIDTH nel suo DXF), quale fermavetro usare: "FERMAVETRO RETTO PL62"
 * con spazio 58,5 vuole PL1425 dal 26 al 28 mm e PL1418 dal 33 al 35.
 *
 * Verificato sulle commesse calcolate in FP PRO: 485 vetri su 493 hanno il fermavetro della regola,
 * con lo spessore arrotondato all'intero piu' vicino (32,8 -> 33 -> PL1418). Gli 8 diversi sono
 * fermavetri cambiati a mano in commessa. Un gruppo con un solo spazio utile vale per qualunque
 * profilo (ES40: 35,5, anche con l'anta ES4312 da 11).
 */
import type { NodoStruttura } from '../strutture-xml'

/** Riga di fp_accostamenti con le regole dei fermavetri (scritta dal ponte) */
export const RIGA_FERMAVETRI = '#fermavetri'

export interface RegoleFermavetri {
  /** gruppo (PaneTableCode) -> "spessore|spazio utile" -> DXF del fermavetro ('' = senza fermavetro) */
  gruppi: Record<string, Record<string, string>>
  /** DXF in maiuscolo -> PANE_WIDTH (spazio utile per il vetro) */
  spazi: Record<string, number>
}

const FERMAVETRO = 8180
const RIEMPIMENTI = new Set([8510, 8500])
const RIPORTI = new Set([8150, 8160])
const TENGONO = new Set([8610, 8620, 8600])

/** "AL_COM|PL1425" di FP PRO -> "AL_COM\PL1425.DXF" ('' resta '') */
export function dxfDaCodiceFp(codice: string): string {
  const c = codice.trim()
  return c ? `${c.replace('|', '\\').toUpperCase()}.DXF` : ''
}

const chiave = (spessore: number, spazio: number) => `${spessore}|${Number(spazio)}`

/** Regole dalle righe di combinazioniriempimenti e dagli spazi utili letti dai DXF */
export function regoleDaTabella(
  righe: { gruppo: string; spessore: number; spazio: number; fermavetro: string }[], spazi: Record<string, number>,
): RegoleFermavetri {
  const gruppi: RegoleFermavetri['gruppi'] = {}
  for (const r of righe) {
    const g = (gruppi[r.gruppo.toUpperCase()] ??= {})
    g[chiave(Number(r.spessore), Number(r.spazio))] = dxfDaCodiceFp(r.fermavetro)
  }
  return { gruppi, spazi }
}

/**
 * Fermavetro della regola: null se il gruppo non c'e', se lo spazio utile non si decide (piu' spazi nel
 * gruppo e profilo senza uno di quelli) o se lo spessore non ha riga. '' = gruppo senza fermavetro.
 */
export function fermavetroDaRegola(regole: RegoleFermavetri, gruppo: string, spessore: number, spaziProfilo: number[]): string | null {
  const g = regole.gruppi[gruppo.toUpperCase()]
  if (!g || !(spessore > 0)) return null
  const spazi = [...new Set(Object.keys(g).map(k => Number(k.split('|')[1])))]
  const propri = [...new Set(spaziProfilo)].filter(s => spazi.includes(s))
  const spazio = spazi.length === 1 ? spazi[0] : propri.length === 1 ? propri[0] : null
  if (spazio === null) return null
  return g[chiave(Math.round(spessore), spazio)] ?? null
}

/**
 * Albero con il fermavetro della regola sui vetri scelti in cantiere. Un vetro come quello della struttura,
 * un gruppo senza regola o senza fermavetro lasciano il fermavetro della struttura.
 * vetriScelti: codice nodo -> codice vetro; spessori: codice vetro (maiuscolo) -> mm.
 */
export function applicaFermavetri(
  albero: NodoStruttura[], vetriScelti: Record<string, string> | undefined, spessori: Record<string, number>, regole: RegoleFermavetri | null,
): NodoStruttura[] {
  if (!regole || !vetriScelti || Object.keys(vetriScelti).length === 0) return albero
  const visita = (n: NodoStruttura, padri: NodoStruttura[]): NodoStruttura => {
    const figli = n.figli.map(f => visita(f, [...padri, n]))
    const fermavetri = n.pezzi.filter(p => p.tipo === FERMAVETRO && p.dxf)
    if (!n.gruppoRiempimento || fermavetri.length === 0) return figli === n.figli ? n : { ...n, figli }
    const codici = [n, ...tutti(n.figli)].map(x => String(x.codice))
    const vetro = codici.map(c => vetriScelti[c]).find(Boolean)
    const struttura = [n, ...tutti(n.figli)].flatMap(x => x.pezzi).find(p => RIEMPIMENTI.has(p.tipo))?.dxf
    const nomeStruttura = struttura?.split(/[\\/]/).pop()?.replace(/\.dxf$/i, '').toUpperCase()
    const spessore = vetro ? spessori[vetro.toUpperCase()] : undefined
    if (!vetro || vetro.toUpperCase() === nomeStruttura || spessore === undefined) return { ...n, figli }
    const tiene = [...padri].reverse().find(p => TENGONO.has(p.tipo))
    const spazi = (tiene?.pezzi ?? [])
      .filter(p => p.dxf && !RIEMPIMENTI.has(p.tipo) && !RIPORTI.has(p.tipo))
      .map(p => regole.spazi[p.dxf.toUpperCase()]).filter((s): s is number => s > 0)
    const nuovo = fermavetroDaRegola(regole, n.gruppoRiempimento, spessore, spazi)
    if (!nuovo) return { ...n, figli }
    const serie = nuovo.split('\\')[0]
    return {
      ...n, figli,
      pezzi: n.pezzi.map(p => (p.tipo === FERMAVETRO && p.dxf ? { ...p, dxf: nuovo, serie } : p)),
    }
  }
  return albero.map(n => visita(n, []))
}

const tutti = (n: NodoStruttura[]): NodoStruttura[] => n.flatMap(x => [x, ...tutti(x.figli)])
