// Regole di unione tra rilievi del telefono e del server: vince il piu' recente.
import type { AssegnazioniGrafico, PosizioneFp, VoceFp } from '@/types/rilievo-fp'

export interface ConData {
  id: string
  aggiornatoAt: string
  daInviare?: number
}

/** Istante in millisecondi: il server scrive "+00:00", il telefono "Z", con o senza millisecondi. */
const istante = (s: string) => Date.parse(s)

/**
 * Righe arrivate dal server da salvare nel telefono: nuove o piu' recenti; mai sopra una
 * modifica locale non inviata piu' recente, mai una riga eliminata nel telefono e non
 * ancora comunicata al server (`esclusi`).
 */
export function remotiDaApplicare<T extends ConData>(
  locali: Map<string, ConData>,
  remoti: T[],
  esclusi: Set<string> = new Set(),
): T[] {
  return remoti.filter(r => {
    if (esclusi.has(r.id)) return false
    const l = locali.get(r.id)
    if (!l) return true
    if (l.daInviare && istante(l.aggiornatoAt) >= istante(r.aggiornatoAt)) return false
    return istante(r.aggiornatoAt) > istante(l.aggiornatoAt)
  })
}

/** Tra le righe inviate, quelle da segnare "inviate": solo se nel frattempo non sono cambiate. */
export function inviateConfermate(inviate: ConData[], attuali: Map<string, ConData>): string[] {
  return inviate.filter(i => attuali.get(i.id)?.aggiornatoAt === i.aggiornatoAt).map(i => i.id)
}

/** Scritture degli ultimi 30 secondi: potrebbero non essere ancora confermate quando si legge. */
export const MARGINE_SCRITTURE_MS = 30_000

/**
 * Dove ripartire la prossima volta: subito dopo l'ultima riga letta (segno, chiave). Se
 * quella riga e' degli ultimi 30 secondi, da 30 secondi fa (chiave null = "da quel segno
 * in poi"): una scrittura nata prima ma confermata dopo la lettura non va persa. Rilegge
 * poche righe, non tutto il catalogo (che ha segni vicini tra loro).
 */
export function posizioneSicura(ultima: PosizioneFp | null, adesso: string): PosizioneFp | null {
  if (!ultima) return null
  const soglia = istante(adesso) - MARGINE_SCRITTURE_MS
  return istante(ultima.segno) <= soglia ? ultima : { segno: new Date(soglia).toISOString(), chiave: null }
}

/**
 * Assegnazioni dell'ufficio (profili, riempimenti) da portare nel telefono. Hanno un istante
 * tutto loro: scriverle non cambia `aggiornatoAt` della voce, quindi `remotiDaApplicare` non
 * le vedrebbe. Solo per voci gia' nel telefono (quelle nuove arrivano intere col bulkPut).
 */
export function assegnazioniDaApplicare(
  locali: Map<string, { assegnazioniAt?: string | null }>,
  remoti: { id: string; assegnazioni?: AssegnazioniGrafico | null; assegnazioniAt?: string | null }[],
): { id: string; assegnazioni: AssegnazioniGrafico | null; assegnazioniAt: string }[] {
  const out: { id: string; assegnazioni: AssegnazioniGrafico | null; assegnazioniAt: string }[] = []
  for (const r of remoti) {
    const l = locali.get(r.id)
    if (!l || !r.assegnazioniAt) continue
    if (l.assegnazioniAt && istante(l.assegnazioniAt) >= istante(r.assegnazioniAt)) continue
    out.push({ id: r.id, assegnazioni: r.assegnazioni ?? null, assegnazioniAt: r.assegnazioniAt })
  }
  return out
}

/**
 * Voce arrivata dal server da scrivere nel telefono: se nel frattempo il telefono ha salvato
 * assegnazioni piu' recenti (l'ufficio le ha appena scelte da qui), restano quelle.
 */
export function conAssegnazioniPiuRecenti<T extends { assegnazioni?: AssegnazioniGrafico | null; assegnazioniAt?: string | null }>(
  remota: T,
  attuale: { assegnazioni?: AssegnazioniGrafico | null; assegnazioniAt?: string | null } | undefined,
): T {
  if (!attuale?.assegnazioniAt) return remota
  if (remota.assegnazioniAt && istante(remota.assegnazioniAt) >= istante(attuale.assegnazioniAt)) return remota
  return { ...remota, assegnazioni: attuale.assegnazioni ?? null, assegnazioniAt: attuale.assegnazioniAt }
}

/**
 * Colonne di una voce scritte dall'invio del telefono (upsert). Solo queste: le colonne dell'ufficio
 * (correzioni_fp, trasmittanza, assegnazioni_grafico) restano come sono nelle voci gia' sul server.
 */
export function rigaVoceDaTelefono(v: VoceFp, orgId: string) {
  return {
    id: v.id, rilievo_id: v.rilievoId, organization_id: orgId, ordine: v.ordine, voce: v.posizione || null,
    quantita: Math.max(1, Math.round(v.quantita)), note: v.note || null, fp: v.fp ?? null, grafico: v.grafico ?? null,
    updated_at: v.aggiornatoAt,
  }
}
