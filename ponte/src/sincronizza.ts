// Copia FP PRO -> Supabase. Prima legge e controlla TUTTE le tabelle, poi scrive:
// se una tabella e' vuota o ha cambiato colonne non si tocca niente.
// Si scrivono solo le righe nuove o cambiate (impronta), per non gonfiare il database.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RowDataPacket } from 'mysql2/promise'
import type { DbLettura } from './mysql-sola-lettura.ts'
import { TABELLE_SYNC, aBlocchi, confrontaRighe, impronta, spiegaErroreMysql, verificaSorgente } from '../../lib/fppro/sync-tabelle.ts'
import type { Riga, RigaEsistente, RigaFp, TabellaSync } from '../../lib/fppro/sync-tabelle.ts'
import { log } from './log.ts'
import { sezioniProfili } from './sezioni-profili.ts'
import { sincronizzaStrutture } from './sincronizza-strutture.ts'
import { sincronizzaAccostamenti } from './sincronizza-accostamenti.ts'
import { sincronizzaNod } from './sincronizza-nod.ts'
import { sincronizzaFermavetri } from './sincronizza-fermavetri.ts'
import { join } from 'node:path'

const BLOCCO = 500
// Non oltre il "Max rows" di PostgREST (1000), altrimenti le pagine tornano troncate.
const PAGINA = 1000

async function leggiEsistenti(supabase: SupabaseClient, tabella: string, orgId: string): Promise<RigaEsistente[]> {
  const righe: RigaEsistente[] = []
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await supabase
      .from(tabella).select('fp_id, impronta, presente')
      .eq('organization_id', orgId).order('fp_id').range(da, da + PAGINA - 1)
    if (error) throw new Error(`${tabella}: ${error.message}`)
    righe.push(...(data as RigaEsistente[]))
    if (data.length < PAGINA) return righe
  }
}

export async function sincronizza(
  db: DbLettura,
  supabase: SupabaseClient,
  orgId: string,
  cartellaStrutture: string,
  /** Cartella dei file del ponte (log): ci sta la cache dei jobrecord gia' letti per gli accostamenti */
  cartellaPonte?: string,
): Promise<Record<string, number>> {
  const lette: { t: TabellaSync; righe: RigaFp[] }[] = []
  for (const t of TABELLE_SYNC) {
    let colonne: RowDataPacket[]
    let righe: RowDataPacket[]
    try {
      colonne = await db.leggi(
        'select column_name as c from information_schema.columns where table_schema = database() and table_name = ?',
        [t.mysql],
      )
      righe = await db.leggi(t.sql)
    } catch (e) {
      throw new Error(spiegaErroreMysql(e))
    }
    const errore = verificaSorgente(t, righe as Riga[], colonne.map(r => String(r.c)))
    if (errore) throw new Error(errore)
    // Una riga per fp_id: le tabelle senza chiave (scarti) possono dare piu' righe per codice,
    // la prima e' quella da tenere.
    const unica = new Map<number, ReturnType<typeof t.mappa>>()
    for (const r of (righe as Riga[]).map(t.mappa)) if (!unica.has(r.fp_id)) unica.set(r.fp_id, r)
    lette.push({ t, righe: [...unica.values()] })
    log(`Letta ${t.mysql}: ${righe.length} righe`)
  }

  // Misure in vista dai DXF dei profili: si scrivono come una tabella in piu'.
  const profili = lette.find(l => l.t.supabase === 'fp_profili')?.righe ?? []
  const serie = lette.find(l => l.t.supabase === 'fp_serie')?.righe ?? []
  const sezioni = await sezioniProfili(profili, serie, cartellaStrutture)
  if (sezioni.length > 0) {
    lette.push({ t: { mysql: '(DXF)', supabase: 'fp_profili_sezioni', sql: '', colonne: [], mappa: r => r as RigaFp }, righe: sezioni })
  }

  const esito: Record<string, number> = {}
  for (const { t, righe } of lette) {
    const ora = new Date().toISOString()
    const { daScrivere, daSegnareAssenti } = confrontaRighe(righe, await leggiEsistenti(supabase, t.supabase, orgId))
    for (const blocco of aBlocchi(daScrivere, BLOCCO)) {
      const { error } = await supabase.from(t.supabase).upsert(
        blocco.map(r => ({ ...r, impronta: impronta(r), organization_id: orgId, presente: true, sincronizzato_at: ora })),
        { onConflict: 'organization_id,fp_id' },
      )
      if (error) throw new Error(`${t.supabase}: ${error.message}`)
    }
    // Non si cancella: rilievi e preventivi potrebbero puntare a queste righe.
    for (const ids of aBlocchi(daSegnareAssenti, BLOCCO)) {
      const { error } = await supabase
        .from(t.supabase).update({ presente: false, sincronizzato_at: ora })
        .eq('organization_id', orgId).in('fp_id', ids)
      if (error) throw new Error(`${t.supabase}: ${error.message}`)
    }
    esito[t.supabase] = righe.length
    log(`${t.supabase}: ${righe.length} righe in FP PRO, ${daScrivere.length} scritte, ${daSegnareAssenti.length} non piu' presenti`)
  }
  const strutture = await sincronizzaStrutture(supabase, orgId, cartellaStrutture)
  esito.fp_strutture = strutture.lette
  esito.fp_strutture_errori = strutture.errori
  // Accostamenti dalle commesse calcolate: un di piu', se non riesce il resto della sincronizzazione vale.
  if (cartellaPonte) {
    try {
      const acc = await sincronizzaAccostamenti(supabase, orgId, cartellaStrutture, join(cartellaPonte, 'accostamenti-cache.json'))
      esito.fp_accostamenti = acc.campioni
    } catch (e) {
      log(`Accostamenti non sincronizzati: ${e instanceof Error ? e.message : String(e)}`)
      esito.fp_accostamenti_errori = 1
    }
  }
  // Coppie profilo + riempimento dei NOD (trasmittanza): come gli accostamenti, un di piu'.
  try {
    esito.fp_nod_riempimenti = (await sincronizzaNod(supabase, orgId, cartellaStrutture)).coppie
  } catch (e) {
    log(`NOD riempimenti non sincronizzati: ${e instanceof Error ? e.message : String(e)}`)
    esito.fp_nod_riempimenti_errori = 1
  }
  // Regole dei fermavetri secondo lo spessore del vetro (trasmittanza): un di piu'.
  try {
    esito.fp_fermavetri = await sincronizzaFermavetri(db, supabase, orgId, cartellaStrutture)
  } catch (e) {
    log(`Fermavetri non sincronizzati: ${e instanceof Error ? e.message : String(e)}`)
    esito.fp_fermavetri_errori = 1
  }
  return esito
}
