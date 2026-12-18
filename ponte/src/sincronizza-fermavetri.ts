// Regole dei fermavetri di FP PRO -> riga '#fermavetri' di fp_accostamenti (niente tabella nuova).
// combinazioniriempimenti: gruppo (PaneTableCode del nodo del vetro) + spessore del vetro + spazio utile
// del profilo che tiene il vetro -> fermavetro. Lo spazio utile e' PANE_WIDTH nel DXF del profilo.
// Il database di FP PRO si legge soltanto (DbLettura).
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DbLettura } from './mysql-sola-lettura.ts'
import { RIGA_FERMAVETRI, regoleDaTabella } from '../../lib/fppro/calcolo/fermavetri.ts'
import { log } from './log.ts'

export async function sincronizzaFermavetri(db: DbLettura, supabase: SupabaseClient, orgId: string, cartellaStrutture: string): Promise<number> {
  const righe = await db.leggi(
    'select codiceriempimento as gruppo, spessorevetro as spessore, spazioutile as spazio, codicefermavetro as fermavetro from combinazioniriempimenti',
  )
  const cartellaDxf = join(dirname(cartellaStrutture.replace(/[\\/]+$/, '')), 'DXF')
  const spazi: Record<string, number> = {}
  for (const f of (await readdir(cartellaDxf, { recursive: true })).filter(x => x.toLowerCase().endsWith('.dxf'))) {
    const testo = new TextDecoder('windows-1252').decode(await readFile(join(cartellaDxf, f)))
    const m = testo.match(/PANE_WIDTH:([0-9.]+)/)
    if (m && Number(m[1]) > 0) spazi[f.split(sep).join('\\').toUpperCase()] = Number(m[1])
  }
  const regole = regoleDaTabella(righe.map(r => ({
    gruppo: String(r.gruppo ?? ''), spessore: Number(r.spessore), spazio: Number(r.spazio), fermavetro: String(r.fermavetro ?? ''),
  })).filter(r => r.gruppo), spazi)

  const { data: esistente, error: e1 } = await supabase.from('fp_accostamenti').select('nodi, presente')
    .eq('organization_id', orgId).eq('nome', RIGA_FERMAVETRI).eq('profili', '*').maybeSingle()
  if (e1) throw new Error(`fp_accostamenti: ${e1.message}`)
  const ora = new Date().toISOString()
  if (!esistente || !esistente.presente || JSON.stringify(esistente.nodi) !== JSON.stringify(regole)) {
    const { error } = await supabase.from('fp_accostamenti').upsert({
      organization_id: orgId, nome: RIGA_FERMAVETRI, profili: '*', nodi: regole,
      origine: 'combinazioniriempimenti', file_mtime: ora, presente: true, sincronizzato_at: ora,
    }, { onConflict: 'organization_id,nome,profili' })
    if (error) throw new Error(`fp_accostamenti: ${error.message}`)
  }
  log(`Fermavetri: ${Object.keys(regole.gruppi).length} gruppi, ${righe.length} regole, ${Object.keys(spazi).length} profili con spazio utile`)
  return righe.length
}
