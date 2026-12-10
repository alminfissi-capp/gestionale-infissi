/** Serie di FP PRO attivata per il rilievo (fp_serie.fp_id) */
export interface SerieAttiva { id: string; serieFpId: number; ordine: number }

/** Accessorio dentro una cartella: codice e "serie" del catalogo accessori di FP PRO */
export interface VoceCartella { id: string; codice: string; serieAccessorio: string; descrizione: string | null; ordine: number }

/** Cartella di accessori collegata a una serie dei profili; serieFpId null = generica (tutte le serie) */
export interface CartellaAccessori { id: string; serieFpId: number | null; nome: string; ordine: number; voci: VoceCartella[] }

/** Tutto quello che serve all'editor: si legge intero e si tiene anche nel dispositivo */
export interface ElencoSerieAccessori { serie: SerieAttiva[]; cartelle: CartellaAccessori[] }

/** Serie mostrata nella scelta della voce; attiva=false: tolta dalle Impostazioni ma ancora nella voce */
export interface SerieVisibile { fpId: number; nome: string; descrizione: string | null; attiva: boolean }

export interface GruppoAccessori {
  /** null = cartelle generiche */
  serieFpId: number | null
  nomeSerie: string
  cartelle: { id: string; nome: string; voci: VoceCartella[] }[]
}

export type NomiSerie = Map<number, { nome: string; descrizione: string | null }>
