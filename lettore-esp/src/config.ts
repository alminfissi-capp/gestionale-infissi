// Configurazione: config.json (scritto alla preparazione della cartella) + .env (utente Edilsider, scritto all'installazione).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface ConfigLettore {
  supabaseUrl: string
  anonKey: string
  token: string
  nome: string
  priorita: number
  crmUser: string
  crmPassword: string
  /** PIN del login Edilsider (vuoto se non serve) */
  crmPin: string
}

export function leggiConfig(base: string): ConfigLettore {
  const j = JSON.parse(readFileSync(join(base, 'config.json'), 'utf8')) as Partial<ConfigLettore>
  const cfg: ConfigLettore = {
    supabaseUrl: j.supabaseUrl ?? '',
    anonKey: j.anonKey ?? '',
    token: j.token ?? '',
    nome: j.nome ?? '',
    priorita: Number(j.priorita ?? 1),
    crmUser: process.env.CRM_USER ?? '',
    crmPassword: process.env.CRM_PASSWORD ?? '',
    crmPin: process.env.CRM_PIN ?? '',
  }
  const mancanti = Object.entries(cfg).filter(([k]) => k !== 'crmPin').filter(([, v]) => v === '' || Number.isNaN(v)).map(([k]) => k)
  if (mancanti.length > 0) throw new Error(`Configurazione incompleta: ${mancanti.join(', ')}`)
  return cfg
}
