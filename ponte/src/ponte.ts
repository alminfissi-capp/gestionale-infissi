// Ponte FP PRO <-> WinStudio. Avvio:
//   node --env-file=<.env> ponte/src/ponte.ts             (servizio: segnale + coda)
//   node --env-file=<.env> ponte/src/ponte.ts --una-volta (una sincronizzazione e basta)
import { createClient } from '@supabase/supabase-js'
import { conTempoMassimo, controllaStrutture, devoAccodareSyncGiornaliera, giornoRoma, richiestaBloccata, type GuardiaStrutture } from '../../lib/fppro/ponte-regole.ts'
import { leggiConfig } from './config.ts'
import { apriDbSolaLettura, type DbLettura } from './mysql-sola-lettura.ts'
import { impostaLog, log } from './log.ts'
import { sincronizza } from './sincronizza.ts'
import { improntaStrutture } from './sincronizza-strutture.ts'

const VERSIONE = '1.11.0'
const GIRO_MS = 30_000
// Ogni quanti giri (30 s) si guarda se in FP PRO ci sono strutture nuove o cambiate.
const GIRI_CONTROLLO_STRUTTURE = 4
// La prima sync delle strutture (4.661 file) e' lunga: oltre 60 minuti e' appesa.
const SYNC_MAX_MS = 60 * 60 * 1000

const cfg = leggiConfig()
impostaLog(cfg.logDir)
const supabase = createClient(cfg.supabaseUrl, cfg.serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})
// FP PRO si legge soltanto: connessione in sola lettura, verificata all'avvio (main).
let db: DbLettura

const messaggio = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function segnale(): Promise<void> {
  const { error } = await supabase
    .from('fp_ponte_stato')
    .upsert(
      { organization_id: cfg.orgId, ultimo_segnale_at: new Date().toISOString(), versione: VERSIONE },
      { onConflict: 'organization_id' },
    )
  if (error) throw new Error(error.message)
}

/** Una richiesta rimasta "in corso" vuol dire che il ponte si e' fermato a meta'. */
async function chiudiInterrotte(): Promise<void> {
  const { error } = await supabase
    .from('fp_ponte_richieste')
    .update({ stato: 'errore', finita_at: new Date().toISOString(), errore: 'Interrotta: il ponte si e\' riavviato a meta\' lavoro. Riprova.' })
    .eq('organization_id', cfg.orgId)
    .eq('stato', 'in_corso')
  if (error) throw new Error(error.message)
}

async function accodaGiornaliera(ora: Date): Promise<void> {
  const { data: stato, error: e1 } = await supabase
    .from('fp_ponte_stato').select('ultimo_giorno_auto').eq('organization_id', cfg.orgId).maybeSingle()
  if (e1) throw new Error(e1.message)
  const { count, error: e2 } = await supabase
    .from('fp_ponte_richieste').select('id', { count: 'exact', head: true })
    .eq('organization_id', cfg.orgId).in('stato', ['in_attesa', 'in_corso'])
  if (e2) throw new Error(e2.message)
  if (!devoAccodareSyncGiornaliera(stato?.ultimo_giorno_auto ?? null, ora, (count ?? 0) > 0)) return

  const { error: e3 } = await supabase
    .from('fp_ponte_stato').update({ ultimo_giorno_auto: giornoRoma(ora) }).eq('organization_id', cfg.orgId)
  if (e3) throw new Error(e3.message)
  const { error: e4 } = await supabase
    .from('fp_ponte_richieste').insert({ organization_id: cfg.orgId, tipo: 'sincronizza', automatica: true })
  // 23505 = nel frattempo qualcuno ha premuto Sincronizza: va bene cosi'.
  if (e4 && e4.code !== '23505') throw new Error(e4.message)
  log('Accodata la sincronizzazione giornaliera')
}

let guardiaStrutture: GuardiaStrutture = { base: null, ultima: null }

/**
 * Strutture salvate in FP PRO dopo la sync giornaliera: senza questo controllo
 * arrivavano solo il giorno dopo (o premendo Sincronizza in Catalogo FP PRO).
 */
async function accodaSeStruttureCambiate(): Promise<void> {
  const impronta = await improntaStrutture(cfg.strPath)
  const { count, error } = await supabase
    .from('fp_ponte_richieste').select('id', { count: 'exact', head: true })
    .eq('organization_id', cfg.orgId).in('stato', ['in_attesa', 'in_corso'])
  if (error) throw new Error(error.message)
  const r = controllaStrutture(guardiaStrutture, impronta, (count ?? 0) > 0 || syncInCorso !== null)
  guardiaStrutture = r.guardia
  if (!r.accoda) return
  const { error: e2 } = await supabase
    .from('fp_ponte_richieste').insert({ organization_id: cfg.orgId, tipo: 'sincronizza', automatica: true })
  if (e2 && e2.code !== '23505') throw new Error(e2.message)
  log('Strutture nuove o cambiate in FP PRO: accodata la sincronizzazione')
}

/**
 * Sync ancora in esecuzione. Il tempo massimo chiude la richiesta ma non ferma il
 * lavoro gia' partito: finche' questo non e' finito non se ne avvia un'altra, per non
 * avere due sincronizzazioni che scrivono insieme.
 */
let syncInCorso: Promise<unknown> | null = null

async function eseguiProssima(): Promise<void> {
  if (syncInCorso) return
  const { data: prossima, error } = await supabase
    .from('fp_ponte_richieste').select('id, tipo')
    .eq('organization_id', cfg.orgId).eq('stato', 'in_attesa')
    .order('created_at').limit(1).maybeSingle()
  if (error) throw new Error(error.message)
  if (!prossima) return

  const { data: presa, error: e2 } = await supabase
    .from('fp_ponte_richieste')
    .update({ stato: 'in_corso', iniziata_at: new Date().toISOString() })
    .eq('id', prossima.id).eq('stato', 'in_attesa')
    .select('id').maybeSingle()
  if (e2) throw new Error(e2.message)
  if (!presa) return

  log(`Richiesta ${prossima.id} (${prossima.tipo}) iniziata`)
  try {
    if (prossima.tipo !== 'sincronizza') throw new Error(`Tipo di richiesta sconosciuto: ${prossima.tipo}`)
    // Qualunque sync (giornaliera, pulsante) legge le strutture di adesso: non serve ripeterla.
    const impronta = await improntaStrutture(cfg.strPath)
    if (impronta) guardiaStrutture = { base: impronta, ultima: impronta }
    const lavoro = sincronizza(db, supabase, cfg.orgId, cfg.strPath, cfg.logDir)
    syncInCorso = lavoro
    lavoro.catch(() => {}).finally(() => { syncInCorso = null })
    const esito = await conTempoMassimo(
      lavoro, SYNC_MAX_MS,
      'Sincronizzazione bloccata da oltre 60 minuti: interrotta. Riprova.',
    )
    const fine = new Date().toISOString()
    chiusuraInSospeso = { id: prossima.id, valori: { stato: 'completata', finita_at: fine, esito }, ultimaSync: { ultima_sync_at: fine, ultima_sync_esito: esito } }
    log(`Richiesta ${prossima.id} completata`)
  } catch (e) {
    log(`Richiesta ${prossima.id} fallita: ${messaggio(e)}`)
    chiusuraInSospeso = { id: prossima.id, valori: { stato: 'errore', finita_at: new Date().toISOString(), errore: messaggio(e) } }
  }
  await chiudiInSospeso()
}

/**
 * Chiusura della richiesta (completata/errore). Se la rete e' caduta proprio ora,
 * resta in sospeso e si riprova a ogni giro: una richiesta lasciata "in corso"
 * bloccherebbe tutte le sincronizzazioni.
 */
let chiusuraInSospeso: { id: string; valori: Record<string, unknown>; ultimaSync?: Record<string, unknown> } | null = null

async function chiudiInSospeso(): Promise<void> {
  if (!chiusuraInSospeso) return
  const { id, valori, ultimaSync } = chiusuraInSospeso
  const { error } = await supabase.from('fp_ponte_richieste').update(valori).eq('id', id)
  if (error) throw new Error(`Chiusura richiesta ${id} non riuscita, riprovo: ${error.message}`)
  if (ultimaSync) {
    const { error: e2 } = await supabase.from('fp_ponte_stato').update(ultimaSync).eq('organization_id', cfg.orgId)
    if (e2) throw new Error(`Stato ultima sincronizzazione non salvato, riprovo: ${e2.message}`)
  }
  chiusuraInSospeso = null
}

/** Richieste "in corso" da piu' di 90 minuti: il ponte non ci sta lavorando, si chiudono. */
async function sbloccaRichieste(ora: Date): Promise<void> {
  const { data, error } = await supabase
    .from('fp_ponte_richieste').select('id, iniziata_at')
    .eq('organization_id', cfg.orgId).eq('stato', 'in_corso')
  if (error) throw new Error(error.message)
  for (const r of data ?? []) {
    if (!richiestaBloccata(r.iniziata_at, ora)) continue
    const { error: e2 } = await supabase.from('fp_ponte_richieste')
      .update({ stato: 'errore', finita_at: ora.toISOString(), errore: 'Rimasta bloccata in corso: chiusa automaticamente. Riprova.' })
      .eq('id', r.id).eq('stato', 'in_corso')
    if (e2) throw new Error(e2.message)
    log(`Richiesta ${r.id} bloccata: chiusa`)
  }
}

async function main(): Promise<void> {
  db = await apriDbSolaLettura(cfg.mysql)
  if (process.argv.includes('--una-volta')) {
    const esito = await sincronizza(db, supabase, cfg.orgId, cfg.strPath, cfg.logDir)
    console.log(JSON.stringify(esito, null, 2))
    await db.chiudi()
    return
  }

  log(`Ponte avviato (versione ${VERSIONE}), database di FP PRO in sola lettura`)
  await chiudiInterrotte()
  // Il segnale di vita gira per conto suo: una sync lunga non deve far
  // sembrare il PC spento.
  const battito = () => segnale().catch(e => log(`Segnale non inviato: ${messaggio(e)}`))
  await battito()
  setInterval(battito, GIRO_MS)

  for (let giro = 0; ; giro++) {
    try {
      await chiudiInSospeso()
      await sbloccaRichieste(new Date())
      await accodaGiornaliera(new Date())
      if (giro % GIRI_CONTROLLO_STRUTTURE === 0) await accodaSeStruttureCambiate()
      await eseguiProssima()
    } catch (e) {
      log(`Errore nel giro: ${messaggio(e)}`)
    }
    await new Promise(r => setTimeout(r, GIRO_MS))
  }
}

main().catch(e => {
  log(`Ponte fermato: ${messaggio(e)}`)
  process.exit(1)
})
