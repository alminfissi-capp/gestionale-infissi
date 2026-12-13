// Prova di login a Edilsider, lanciata dall'installazione: stampa LOGIN_OK oppure LOGIN_KO <motivo>.
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { leggiConfig } from './config.ts'
import { messaggio } from './log.ts'
import { creaScraper } from './scraper.ts'

const base = fileURLToPath(new URL('../../', import.meta.url))
const cfg = leggiConfig(base)
const s = creaScraper({ utente: cfg.crmUser, password: cfg.crmPassword, pin: cfg.crmPin, fileStato: join(base, 'stato.json'), log: () => {} })
try {
  await s.prepara()
  console.log('LOGIN_OK')
} catch (e) {
  console.log(`LOGIN_KO ${messaggio(e)}`)
  process.exitCode = 1
} finally {
  await s.chiudi()
}
