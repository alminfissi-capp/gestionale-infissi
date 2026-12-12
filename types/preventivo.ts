export type StatoPreventivo = 'bozza' | 'inviato' | 'accettato' | 'rifiutato' | 'scaduto'

export type ClienteSnapshot = {
  tipo?: 'privato' | 'azienda'
  ragione_sociale?: string | null
  nome: string | null
  cognome: string | null
  telefono: string | null
  email: string | null
  indirizzo: string | null  // legacy
  via?: string | null
  civico?: string | null
  cap?: string | null
  citta?: string | null
  provincia?: string | null
  nazione?: string | null
  codice_sdi?: string | null
  cantiere: string | null
  cf_piva: string | null
}

export type AccessorioSelezionato = {
  id: string
  nome: string
  prezzo: number
  prezzo_acquisto: number
  qty: number
}

export type AccessorioGrigliaSelezionato = {
  id: string
  nome: string
  gruppo: string
  tipo_prezzo: 'pezzo' | 'mq' | 'percentuale'
  prezzo: number
  prezzo_acquisto: number
  mq_minimo: number | null
}

export type AccessorioSuMisuraSelezionato = {
  accessorio_id: string
  gruppo_id: string
  nome: string
  unita: 'pz' | 'mq' | 'ml'
  qty: number
  prezzo_unitario: number
  totale: number
}

export type ConfigSuMisuraArticolo = {
  listino_id: string
  nome_prodotto: string
  larghezza: number
  altezza: number
  mq: number
  finitura_id: string | null
  nome_finitura: string | null
  tipo_maggiorazione_finitura: 'percentuale' | 'mq' | 'fisso' | null
  prezzo_mq_base: number
  prezzo_mq_finale: number
  totale_prodotto: number
  accessori: AccessorioSuMisuraSelezionato[]
  totale_accessori: number
  mano_dopera: number
  spese_varie_percentuale: number | null
  spese_varie_fisso: number | null
  spese_varie_calcolate: number
  utile_percentuale: number | null
  utile_fisso: number | null
  utile_calcolato: number
}

export type ArticoloPreventivoRow = {
  id: string
  preventivo_id: string
  organization_id: string
  tipo: 'listino' | 'libera' | 'listino_libero' | 'scorrevole' | 'su_misura'
  listino_id: string | null
  listino_libero_id: string | null
  prodotto_id: string | null
  accessori_selezionati: AccessorioSelezionato[] | null
  accessori_griglia: AccessorioGrigliaSelezionato[] | null
  tipologia: string
  categoria_nome: string | null
  larghezza_mm: number | null
  altezza_mm: number | null
  larghezza_listino_mm: number | null
  altezza_listino_mm: number | null
  misura_arrotondata: boolean
  finitura_nome: string | null
  finitura_aumento: number
  finitura_aumento_euro: number
  note: string | null
  immagine_url: string | null
  quantita: number
  prezzo_base: number | null
  prezzo_unitario: number
  sconto_articolo: number
  /** Riga in omaggio: prezzo cliente = 0, ma i costi (materiale/posa) restano tracciati */
  omaggio?: boolean
  prezzo_totale_riga: number
  costo_acquisto_unitario: number
  costo_posa: number
  aliquota_iva: number | null
  ordine: number
  created_at: string
  bypass_calcolo: boolean
  costo_prodotto_bypass: number | null
  modalita_prezzo_bypass: 'manuale' | 'percentuale' | null
  percentuale_utile_bypass: number | null
  /** Quota di spese trasporto attribuita a questo articolo (calcolata al volo, non in DB) */
  quota_trasporto?: number
  /** Configurazione completa per articoli tipo 'scorrevole' */
  config_scorrevole?: import('@/types/scorrevoli').ConfigScorrevoleArticolo | null
  /** Configurazione completa per articoli tipo 'su_misura' */
  config_su_misura?: ConfigSuMisuraArticolo | null
  /** Riga nata da una struttura di FP PRO (rilievo + calcolo): resta 'libera', serve all'esportazione in FP PRO */
  config_fppro?: Record<string, unknown> | null
  /** Riga nata da una vetrina inox (Rilievi e progettazione): progetto, minuti e calcolo, vedi ConfigInoxRiga */
  config_inox?: Record<string, unknown> | null
}

// Articolo durante la compilazione del wizard (non ancora salvato)
export type ArticoloWizard = Omit<
  ArticoloPreventivoRow,
  'id' | 'preventivo_id' | 'organization_id' | 'created_at'
> & { tempId: string }

export type Preventivo = {
  id: string
  organization_id: string
  cliente_id: string | null
  numero: string | null
  cliente_snapshot: ClienteSnapshot
  sconto_globale: number
  sconto_importo_fisso: number | null
  /** Provvigione agente: percentuale effettiva sul mio prezzo (voci + trasporto, prima dello sconto) */
  provvigione_percentuale: number
  /** Provvigione scritta in euro: importo esatto (altrimenti null) */
  provvigione_importo_fisso: number | null
  /** Quanto spetta all'agente dopo lo sconto (solo uso interno) */
  provvigione_importo: number
  note: string | null
  subtotale: number
  importo_sconto: number
  totale_articoli: number
  spese_trasporto: number
  modalita_trasporto: 'separato' | 'ripartito'
  totale_costi_acquisto: number
  iva_totale: number
  riepilogo_iva: { aliquota: number; imponibile: number; iva: number }[]
  totale_finale: number
  totale_pezzi: number
  stato: StatoPreventivo
  mostra_sconto_riga: boolean
  share_token: string | null
  condiviso_at: string | null
  visualizzato_at: string | null
  visualizzato_via: 'email' | 'whatsapp' | 'link' | null
  email_aperta_at: string | null
  cataloghi_allegati: string[]
  allegati_pdf: { id: string; nome: string; storage_path: string }[]
  token_conferma: string | null
  firma_documento_id: string | null
  firma_signing_url: string | null
  firma_stato: 'in_attesa' | 'firmato' | 'rifiutato' | 'scaduto' | null
  firma_richiesta_at: string | null
  firma_completata_at: string | null
  firma_pdf_path: string | null
  created_at: string
  updated_at: string
}

export type PreventivoCompleto = Preventivo & {
  articoli: ArticoloPreventivoRow[]
  cataloghi_allegati_data: { id: string; nome: string; url: string }[]
  allegati_pdf_data: { id: string; nome: string; url: string }[]
  allegati_calcoli_data: { id: string; nome: string; storage_path: string; url: string }[]
}

// Payload inviato al Server Action
export type PreventivoInput = {
  clienteId: string | null
  clienteSnapshot: ClienteSnapshot
  numero: string
  articoli: Omit<ArticoloWizard, 'tempId'>[]
  scontoGlobale: number
  scontoImportoFisso: number | null
  /** Articoli col MIO prezzo: la provvigione la applica il server. Assente = nessuna provvigione */
  provvigionePercentuale?: number
  provvigioneImportoFisso?: number | null
  mostraSconto: boolean
  note: string
}
