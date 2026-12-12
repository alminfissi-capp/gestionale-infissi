// Tipi delle vetrine inox (spec docs/superpowers/specs/2026-12-12-vetrine-inox-design.md).
import type { Accessorio, PrezziProgetto, ProgettoInox, TaglioBarre } from '@/lib/inox/motore'
import type { CalcoloVoce } from '@/lib/fppro/calcolo/voce'
import type { OreVoce, PercentualiCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'

/** Listino inox dell'organizzazione; ogni progetto ne tiene una copia */
export interface ListinoInox {
  prices: PrezziProgetto
  /** €/m² per nome del vetro (catalogo GLASS del motore) */
  vetri: Record<string, number>
  acc: Accessorio[]
  cut: TaglioBarre
}

/** Minuti di manodopera per fase, scritti a mano (stesse fasi dei rilievi FP) */
export type MinutiFasi = Record<keyof OreVoce, number>

export interface ProgettoInoxRow {
  id: string
  organization_id: string
  nome: string
  cliente_snapshot: ClienteSnapshotRilievo
  config_prev_fp_id: number | null
  percentuali: PercentualiCalcolo | null
  listino: ListinoInox
  created_at: string
  updated_at: string
}

export interface VetrinaInoxRow {
  id: string
  organization_id: string
  progetto_id: string
  ordine: number
  posizione: string
  quantita: number
  progetto: ProgettoInox
  minuti: Partial<MinutiFasi>
  created_at: string
  updated_at: string
}

/** Contenuto di articoli_preventivo.config_inox */
export interface ConfigInoxRiga {
  progettoId: string
  vetrinaId: string
  progetto: ProgettoInox
  minuti: Partial<MinutiFasi>
  calcolo: CalcoloVoce
}
