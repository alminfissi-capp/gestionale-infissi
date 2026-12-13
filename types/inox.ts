// Tipi delle vetrine inox (spec docs/superpowers/specs/2026-12-12-vetrine-inox-design.md).
import type { Accessorio, Finitura, ModoAccessorio, PrezziProgetto, ProgettoInox, TaglioBarre } from '@/lib/inox/motore'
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
  /** Spessore (mm) per tipo di vetro, dall'archivio; assente nei listini fatti prima dell'archivio */
  spessori?: Record<string, number>
}

export type TipoArticoloInox = 'profilo' | 'accessorio' | 'vetro'
export type StatoCodice = 'proposto' | 'confermato'

/** Riga dell'archivio inox (tabella inox_articoli, spec 2026-12-13) */
export interface ArticoloInox {
  id: string
  tipo: TipoArticoloInox
  /** Codice articolo mostrato (anche senza ESP) */
  codice: string | null
  /** Collegamento al catalogo ESP (catalogo_articoli.codice) */
  codice_esp: string | null
  reparto_esp: number | null
  stato_codice: StatoCodice | null
  /** Solo profili: chiave del catalogo del motore ("40x40x2") e finitura */
  tubo: string | null
  finitura: Finitura | null
  descrizione: string
  immagine_url: string | null
  um_esp: string | null
  lunghezza_barra_mm: number | null
  prezzo_esp: number | null
  prezzo_at: string | null
  prezzo_errore: boolean
  /** Vince sul prezzo ESP; unico prezzo delle righe senza codice */
  costo_manuale: number | null
  /** Solo vetri (mm) */
  spessore: number | null
  /** Solo accessori: quantita' e "per" di partenza */
  q: number | null
  m: ModoAccessorio | null
  ordine: number
  /** Articolo del Magazzino di un altro fornitore (codice = catalogo_articoli.codice); null per ESP e righe a mano */
  fornitore_id: string | null
  /** Calcolati alla lettura dal catalogo del Magazzino, non colonne */
  fornitore_nome: string | null
  prezzo_catalogo: number | null
  um_catalogo: string | null
  /** Il codice collegato non c'e' piu' nel Magazzino */
  fuori_catalogo: boolean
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
  /** Tutta la vetrina e' di un materiale (spec 2026-12-13 materiali) */
  materiale: 'inox' | 'ferro'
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
