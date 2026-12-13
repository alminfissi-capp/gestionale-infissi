// Le sole tre funzioni del database che il PC puo' usare (chiave pubblica + token del PC).
import type { ConfigLettore } from './config.ts'

export interface RichiestaEsp { id: string; codice: string; reparto: number | null }

async function rpc<T>(cfg: ConfigLettore, nome: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(20_000),
  })
  if (!r.ok) throw new Error(`${nome}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
  return (await r.json()) as T
}

/** pronto = in grado di entrare in Edilsider: se false la riserva prende il lavoro. */
export const segnale = (cfg: ConfigLettore, versione: string, nOrdine: string | null, pronto: boolean) =>
  rpc<boolean>(cfg, 'esp_lettore_segnale', { p_token: cfg.token, p_versione: versione, p_n_ordine: nOrdine, p_pronto: pronto })

export async function prendi(cfg: ConfigLettore): Promise<RichiestaEsp | null> {
  const righe = await rpc<RichiestaEsp[]>(cfg, 'esp_lettore_prendi', { p_token: cfg.token })
  return righe[0] ?? null
}

export const chiudi = (cfg: ConfigLettore, id: string, stato: 'completata' | 'non_trovato' | 'errore', risultato: unknown, errore: string | null) =>
  rpc<boolean>(cfg, 'esp_lettore_chiudi', { p_token: cfg.token, p_id: id, p_stato: stato, p_risultato: risultato, p_errore: errore })
