// Lettore prezzi ESP per WinStudio: prende le richieste dalla coda, legge Edilsider, scrive il risultato.
// Avvio: node --env-file=<base>\.env <base>\lettore-esp\src\lettore.ts   (base = C:\LettoreESP)
// Spec: docs/superpowers/specs/2026-12-13-lettore-esp-pc-design.md
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { leggiConfig } from './config.ts'
import { impostaLog, log, messaggio } from './log.ts'
import { chiudi, prendi, segnale } from './rpc.ts'
import { creaScraper } from './scraper.ts'

const VERSIONE = '1.1.0'
const SEGNALE_MS = 30_000
const GIRO_MS = 1_500
// La riserva chiude Edilsider dopo 20 minuti senza lavoro: cosi' non tiene una seconda sessione aperta
const RISERVA_CHIUDE_DOPO_MS = 20 * 60_000
// Login non riuscito: niente richieste (lavora la riserva) e nuovo tentativo dopo 5 minuti
const RIPROVA_LOGIN_MS = 5 * 60_000

const attendi = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))
const base = fileURLToPath(new URL('../../', import.meta.url))

async function main(): Promise<void> {
  impostaLog(join(base, 'log'))
  const cfg = leggiConfig(base)
  log(`Lettore ESP ${VERSIONE} avviato: ${cfg.nome}, ${cfg.priorita === 1 ? 'principale' : 'riserva'}`)
  const scraper = creaScraper({ utente: cfg.crmUser, password: cfg.crmPassword, pin: cfg.crmPin, fileStato: join(base, 'stato.json'), log })

  let tokenSegnalato = false
  const segnala = async () => {
    try {
      const ok = await segnale(cfg, VERSIONE, scraper.nOrdine(), scraper.loginFallitoAt() == null)
      if (!ok && !tokenSegnalato) log('Token non valido: questo PC non e\' registrato in WinStudio (rifai la cartella)')
      tokenSegnalato = !ok
    } catch (e) {
      log(`Segnale non inviato: ${messaggio(e)}`)
    }
  }
  await segnala()
  setInterval(() => void segnala(), SEGNALE_MS)

  // Il principale apre subito Edilsider (prima richiesta veloce); la riserva solo quando serve
  if (cfg.priorita === 1) scraper.prepara().catch(e => log(`Login a Edilsider non riuscito, riprovo tra 5 minuti: ${messaggio(e)}`))

  let ultimoLavoro = Date.now()
  let erroriCoda = 0
  for (;;) {
    const fallito = scraper.loginFallitoAt()
    if (fallito != null) {
      if (Date.now() - fallito < RIPROVA_LOGIN_MS) { await attendi(GIRO_MS); continue }
      try {
        await scraper.prepara()
        log('Login a Edilsider riuscito: riprendo le richieste')
        void segnala()
      } catch (e) {
        log(`Login a Edilsider ancora non riuscito, riprovo tra 5 minuti: ${messaggio(e)}`)
      }
      continue
    }

    let r = null
    try {
      r = await prendi(cfg)
      erroriCoda = 0
    } catch (e) {
      if (erroriCoda++ % 20 === 0) log(`Coda non raggiungibile: ${messaggio(e)}`)
      await attendi(10_000)
      continue
    }
    if (!r) {
      if (cfg.priorita > 1 && scraper.attivo() && Date.now() - ultimoLavoro > RISERVA_CHIUDE_DOPO_MS) {
        log('Riserva ferma da 20 minuti: chiudo Edilsider')
        await scraper.chiudi()
      }
      await attendi(GIRO_MS)
      continue
    }

    const inizio = Date.now()
    log(`Richiesta ${r.codice}${r.reparto ? ` (rep.${r.reparto})` : ''}`)
    let stato: 'completata' | 'non_trovato' | 'errore'
    let risultato: unknown = null
    let errore: string | null = null
    try {
      const d = await scraper.leggi(r.codice, r.reparto)
      if (d) { stato = 'completata'; risultato = d } else stato = 'non_trovato'
    } catch (e) {
      stato = 'errore'
      errore = messaggio(e)
      // browser in uno stato dubbio: si riparte pulito alla prossima richiesta
      await scraper.chiudi()
      if (scraper.loginFallitoAt() != null) {
        log('Edilsider non mi fa entrare: lascio le richieste alla riserva e riprovo tra 5 minuti')
        void segnala()
      }
    }
    log(`${r.codice}: ${stato}${errore ? ` (${errore})` : ''} in ${Math.round((Date.now() - inizio) / 1000)} s`)
    ultimoLavoro = Date.now()

    for (let i = 0; i < 5; i++) {
      try { await chiudi(cfg, r.id, stato, risultato, errore); break } catch (e) {
        log(`Risultato non consegnato, riprovo: ${messaggio(e)}`)
        await attendi(3_000)
      }
    }
  }
}

main().catch(e => {
  log(`Lettore fermo: ${messaggio(e)}`)
  // l'avvio automatico lo fa ripartire dopo 30 s
  process.exit(1)
})
