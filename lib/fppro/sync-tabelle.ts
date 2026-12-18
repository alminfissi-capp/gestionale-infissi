/**
 * Tabelle di FP PRO (MySQL fp_pro32_edilsider) copiate nelle tabelle fp_* di Supabase.
 *
 * Lo usa il ponte sul PC (ponte/src/sincronizza.ts), che lo esegue con Node SENZA
 * build: questo file non deve importare nulla (niente alias '@/', niente altri file).
 *
 * I decimali arrivano da mysql2 come stringhe ('374.4250'): passano sempre da numero().
 */

export type Riga = Record<string, unknown>

export interface RigaFp {
  fp_id: number
  dati: Record<string, unknown>
  [colonna: string]: unknown
}

export interface TabellaSync {
  /** Tabella MySQL di cui si controllano le colonne */
  mysql: string
  /** Tabella Supabase di destinazione */
  supabase: string
  sql: string
  /** Colonne MySQL usate da mappa(): se ne manca una, la sync si ferma */
  colonne: string[]
  mappa: (r: Riga) => RigaFp
}

export function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function testo(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

/** In FP PRO "vero" e' 1 oppure -1 */
export function flag(v: unknown): boolean {
  return v !== null && v !== undefined && Number(v) !== 0
}

/** Riga originale senza i campi vuoti: va in `dati` per usi futuri. */
export function compatta(r: Riga): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(r)) {
    if (v === null || v === undefined || v === '') continue
    if (v instanceof Date) {
      out[k] = v.toISOString()
      continue
    }
    if (typeof v === 'object') continue // blob/binari: non servono
    out[k] = v
  }
  return out
}

function id(v: unknown): number {
  const n = numero(v)
  if (n === null) throw new Error(`id non valido: ${String(v)}`)
  return n
}

/** Intero positivo stabile da un codice (per tabelle MySQL senza chiave). */
function hashCodice(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return Math.abs(h) || 1
}

export const TABELLE_SYNC: TabellaSync[] = [
  {
    mysql: 'serie_profili',
    supabase: 'fp_serie',
    sql: 'select * from serie_profili order by pkid',
    colonne: ['pkid', 'serie', 'nomeestesoserie', 'visibile'],
    mappa: r => ({
      fp_id: id(r.pkid),
      nome: testo(r.serie) ?? `#${String(r.pkid)}`,
      descrizione: testo(r.nomeestesoserie),
      visibile: r.visibile === null || r.visibile === undefined ? true : flag(r.visibile),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'profili',
    supabase: 'fp_profili',
    sql: 'select * from profili order by pkid',
    colonne: ['pkid', 'serieid', 'codice', 'descr', 'kg_ml', 'larghezza', 'costo_kg', 'costo_ml',
      'varlistino', 'tolleranza_estrusione', 'nome_file_dxf'],
    mappa: r => ({
      fp_id: id(r.pkid),
      serie_fp_id: numero(r.serieid),
      codice: testo(r.codice) ?? `#${String(r.pkid)}`,
      descrizione: testo(r.descr),
      kg_ml: numero(r.kg_ml),
      larghezza: numero(r.larghezza),
      costo_kg: numero(r.costo_kg),
      costo_ml: numero(r.costo_ml),
      var_listino: numero(r.varlistino),
      tolleranza_estrusione: numero(r.tolleranza_estrusione),
      file_dxf: testo(r.nome_file_dxf),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'costo_profili',
    supabase: 'fp_profili_costi',
    sql: 'select * from costo_profili order by pkid',
    colonne: ['pkid', 'profiloid', 'trattsupid', 'codiceproftrattato', 'costo_kg', 'costo_ml', 'varlistino'],
    mappa: r => ({
      fp_id: id(r.pkid),
      profilo_fp_id: id(r.profiloid),
      colore_fp_id: numero(r.trattsupid),
      codice_trattato: testo(r.codiceproftrattato),
      costo_kg: numero(r.costo_kg),
      costo_ml: numero(r.costo_ml),
      var_listino: numero(r.varlistino),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'trattamenti_superficiali',
    supabase: 'fp_colori',
    sql: 'select * from trattamenti_superficiali order by pkid',
    colonne: ['pkid', 'descr', 'tipo', 'costo_kg', 'costo_ml', 'costomq', 'isforprof', 'isforfit',
      'isforglass', 'rgbortexture'],
    mappa: r => ({
      fp_id: id(r.pkid),
      descrizione: testo(r.descr) ?? `#${String(r.pkid)}`,
      tipo: numero(r.tipo),
      costo_kg: numero(r.costo_kg),
      costo_ml: numero(r.costo_ml),
      costo_mq: numero(r.costomq),
      per_profili: flag(r.isforprof),
      per_accessori: flag(r.isforfit),
      per_vetri: flag(r.isforglass),
      rgb: testo(r.rgbortexture),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'accessori',
    supabase: 'fp_accessori',
    // Marchio della serie (es. MEDISYSTEM): per sfogliare gli accessori da aggiungere alla voce.
    sql: 'select a.*, sa.serie as serie_nome, ma.marca as marca_nome from accessori a ' +
      'left join serie_accessori sa on sa.pkid = a.serieid ' +
      'left join marca_accessori ma on ma.pkid = sa.marcaid order by a.pkid',
    colonne: ['pkid', 'serieid', 'codice', 'descr', 'costo_grezzo', 'un_vend', 'confezione',
      'min_fatt', 'varlistino'],
    mappa: r => ({
      fp_id: id(r.pkid),
      serie: testo(r.serie_nome),
      codice: testo(r.codice) ?? `#${String(r.pkid)}`,
      descrizione: testo(r.descr),
      prezzo: numero(r.costo_grezzo),
      unita_vendita: numero(r.un_vend),
      confezione: numero(r.confezione),
      min_fatt: numero(r.min_fatt),
      var_listino: numero(r.varlistino),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'costo_accessori',
    supabase: 'fp_accessori_costi',
    sql: 'select * from costo_accessori order by pkid',
    colonne: ['pkid', 'accessorioid', 'trattsupid', 'codiceacctrattato', 'ppu_vend', 'costounitario',
      'un_vend', 'varlistino'],
    mappa: r => ({
      fp_id: id(r.pkid),
      accessorio_fp_id: id(r.accessorioid),
      colore_fp_id: numero(r.trattsupid),
      codice_trattato: testo(r.codiceacctrattato),
      prezzo: numero(r.ppu_vend),
      costo_unitario: numero(r.costounitario),
      unita_vendita: numero(r.un_vend),
      var_listino: numero(r.varlistino),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'vetri',
    supabase: 'fp_vetri',
    sql: 'select * from vetri order by pkid',
    colonne: ['pkid', 'codice', 'descr', 'costo_grezzo', 'min_fatt', 'spessore', 'kg_mq', 'varlistino',
      'vetroisolante'],
    mappa: r => ({
      fp_id: id(r.pkid),
      codice: testo(r.codice) ?? `#${String(r.pkid)}`,
      descrizione: testo(r.descr),
      prezzo_mq: numero(r.costo_grezzo),
      min_fatt: numero(r.min_fatt),
      spessore: numero(r.spessore),
      kg_mq: numero(r.kg_mq),
      var_listino: numero(r.varlistino),
      isolante: flag(r.vetroisolante),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'kit',
    supabase: 'fp_kit',
    sql: 'select * from kit order by pkid',
    colonne: ['pkid', 'gruppoid', 'nomekit', 'descr', 'opzionale', 'predefinito', 'numeroante',
      'l_vano_min', 'l_vano_max', 'h_vano_min', 'h_vano_max'],
    mappa: r => ({
      fp_id: id(r.pkid),
      nome: testo(r.nomekit) ?? `#${String(r.pkid)}`,
      descrizione: testo(r.descr),
      gruppo_fp_id: numero(r.gruppoid),
      opzionale: flag(r.opzionale),
      predefinito: flag(r.predefinito),
      numero_ante: numero(r.numeroante),
      l_min: numero(r.l_vano_min),
      l_max: numero(r.l_vano_max),
      h_min: numero(r.h_vano_min),
      h_max: numero(r.h_vano_max),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'dettagliokit',
    supabase: 'fp_kit_righe',
    sql: 'select * from dettagliokit order by iditem',
    colonne: ['iditem', 'kitid', 'tipo', 'codice', 'descr', 'num_base', 'opzionale', 'dim_rif',
      'lim_inf_range', 'lim_sup_range', 'step', 'formulal', 'formulah', 'formular', 'formuladist'],
    mappa: r => ({
      fp_id: id(r.iditem),
      kit_fp_id: id(r.kitid),
      tipo: numero(r.tipo),
      codice: testo(r.codice),
      descrizione: testo(r.descr),
      quantita: numero(r.num_base),
      opzionale: flag(r.opzionale),
      dim_rif: numero(r.dim_rif),
      lim_inf: numero(r.lim_inf_range),
      lim_sup: numero(r.lim_sup_range),
      passo: numero(r.step),
      formula_l: testo(r.formulal),
      formula_h: testo(r.formulah),
      formula_r: testo(r.formular),
      formula_dist: testo(r.formuladist),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'configprev',
    supabase: 'fp_config_prev',
    sql: 'select * from configprev order by pkid',
    colonne: ['pkid', 'nome', 'spesegen', 'utile', 'provvigione', 'costotaglio', 'costolav', 'costomont',
      'costoassemblaggio', 'costoposa', 'imballo', 'viaggio', 'matvari', 'altro'],
    mappa: r => ({
      fp_id: id(r.pkid),
      nome: testo(r.nome) ?? `#${String(r.pkid)}`,
      spese_generali: numero(r.spesegen),
      utile: numero(r.utile),
      provvigione: numero(r.provvigione),
      costo_taglio: numero(r.costotaglio),
      costo_lavorazione: numero(r.costolav),
      costo_montaggio: numero(r.costomont),
      costo_assemblaggio: numero(r.costoassemblaggio),
      costo_posa: numero(r.costoposa),
      imballo: numero(r.imballo),
      viaggio: numero(r.viaggio),
      materiali_vari: numero(r.matvari),
      altro: numero(r.altro),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'barlen',
    supabase: 'fp_barre',
    sql: 'select * from barlen order by pkid',
    colonne: ['pkid', 'profiloid', 'lung'],
    mappa: r => ({ fp_id: id(r.pkid), profilo_fp_id: numero(r.profiloid), lunghezza: numero(r.lung), dati: compatta(r) }),
  },
  {
    mysql: 'pannelli',
    supabase: 'fp_pannelli',
    sql: 'select * from pannelli order by pkid',
    colonne: ['pkid', 'codice', 'descr', 'costo_grezzo', 'min_fatt'],
    mappa: r => ({
      fp_id: id(r.pkid),
      codice: testo(r.codice) ?? `#${String(r.pkid)}`,
      descrizione: testo(r.descr),
      prezzo_mq: numero(r.costo_grezzo),
      min_fatt: numero(r.min_fatt),
      dati: compatta(r),
    }),
  },
  {
    mysql: 'profilicomponenti',
    supabase: 'fp_profili_componenti',
    sql: 'select * from profilicomponenti order by pkid',
    colonne: ['pkid', 'profcompostoid', 'profcomponenteid', 'master', 'type', 'offset'],
    mappa: r => ({
      fp_id: id(r.pkid),
      composto_fp_id: numero(r.profcompostoid),
      componente_fp_id: numero(r.profcomponenteid),
      principale: flag(r.master),
      tipo: numero(r.type),
      offset_mm: numero(r.offset),
      dati: compatta(r),
    }),
  },
  {
    // Nessuna chiave in MySQL: una riga per codice (lo scarto piu' frequente viene per primo,
    // il ponte tiene la prima riga per fp_id), fp_id = hash del codice.
    mysql: 'serie_profili_scarti',
    supabase: 'fp_scarti',
    sql: 'select codice, frontwaste, endwaste from serie_profili_scarti where codice is not null ' +
      'group by codice, frontwaste, endwaste order by codice, count(*) desc',
    colonne: ['codice', 'frontwaste', 'endwaste'],
    mappa: r => ({
      fp_id: hashCodice(testo(r.codice) ?? ''),
      codice: testo(r.codice) ?? '',
      testa: numero(r.frontwaste),
      coda: numero(r.endwaste),
      dati: compatta(r),
    }),
  },
  {
    // Serie dei profili a cui vale una riga di kit (nessuna riga = vale per tutte).
    mysql: 'serieprofilidettagliokit',
    supabase: 'fp_kit_righe_serie',
    sql: 'select * from serieprofilidettagliokit order by pkid',
    colonne: ['pkid', 'iddettagliokit', 'serieprof'],
    mappa: r => ({ fp_id: id(r.pkid), riga_fp_id: numero(r.iddettagliokit), serie: testo(r.serieprof), dati: compatta(r) }),
  },
  {
    // Accessori "contenitore" (es. kit cerniere) e quelli che contengono.
    mysql: 'accessoricollegati',
    supabase: 'fp_accessori_collegati',
    sql: 'select c.*, ap.codice as codice_principale, ac.codice as codice_collegato, sa.serie as serie_collegato ' +
      'from accessoricollegati c join accessori ap on ap.pkid = c.idaccprincipale ' +
      'join accessori ac on ac.pkid = c.idacccollegato left join serie_accessori sa on sa.pkid = ac.serieid order by c.pkid',
    colonne: ['pkid', 'idaccprincipale', 'idacccollegato', 'num_base', 'tipo', 'opzionale'],
    mappa: r => ({
      fp_id: id(r.pkid),
      codice_principale: testo(r.codice_principale),
      codice_collegato: testo(r.codice_collegato),
      serie_collegato: testo(r.serie_collegato),
      quantita: numero(r.num_base),
      tipo: numero(r.tipo),
      opzionale: flag(r.opzionale),
      dati: compatta(r),
    }),
  },
  {
    // Gruppi di alternative dei kit e degli accessori facoltativi (fp_kit.dati.raggruppamentoid,
    // fp_kit_righe.dati.gruppoid): nome della domanda e tipo (0 scegli uno, 1 facoltativo, 2 piu' di uno).
    mysql: 'gruppiopzkit',
    supabase: 'fp_kit_gruppi',
    sql: 'select * from gruppiopzkit order by pkid',
    colonne: ['pkid', 'descrizione', 'grptype'],
    mappa: r => ({ fp_id: id(r.pkid), descrizione: testo(r.descrizione), tipo: numero(r.grptype), dati: compatta(r) }),
  },
  {
    // Fissaggi dei profili (squadrette, cavallotti) per sistema di giunzione (filtro): FP PRO li
    // conta per angolo coi filtri scritti nella struttura (lib/fppro/calcolo/fissaggi.ts, 2026-11-15).
    mysql: 'fissaggi',
    supabase: 'fp_fissaggi',
    sql: 'select f.*, p.codice as codice_profilo, p.serieid as serie_profilo, a.codice as codice_accessorio from fissaggi f ' +
      'join profili p on p.pkid = f.idprof join accessori a on a.pkid = f.idacc order by f.pkid',
    colonne: ['pkid', 'idprof', 'idacc', 'num_base', 'dim_rif', 'filtro', 'tipo', 'opzionale'],
    mappa: r => ({
      fp_id: id(r.pkid),
      codice_profilo: testo(r.codice_profilo),
      codice_accessorio: testo(r.codice_accessorio),
      serie_fp_id: numero(r.serie_profilo),
      quantita: numero(r.num_base),
      dim_rif: numero(r.dim_rif),
      filtro: testo(r.filtro),
      dati: compatta(r),
    }),
  },
  {
    // Sistemi di giunzione per serie: senza filtri nella struttura FP PRO usa quelli con l'ordine piu' basso.
    mysql: 'serie_profilo_fissaggi',
    supabase: 'fp_serie_fissaggi',
    sql: 'select * from serie_profilo_fissaggi order by pkid',
    colonne: ['pkid', 'id_serie', 'ordine', 'tipo', 'filtro_guid'],
    mappa: r => ({
      fp_id: id(r.pkid), serie_fp_id: numero(r.id_serie), ordine: numero(r.ordine), tipo: numero(r.tipo),
      filtro: testo(r.filtro_guid), dati: compatta(r),
    }),
  },
  {
    // Uf per incrocio di profili (certificati di trasmittanza, 2026-12-17): fino a 10 coppie
    // serie/codice; riga con codici vuoti = Uf della serie. FP PRO le cerca in GET_TTPROFILI.
    mysql: 'termotrasmprofcomb',
    supabase: 'fp_trasmittanze_incroci',
    sql: 'select * from termotrasmprofcomb order by pkid',
    colonne: ['pkid', 'trasmittanzatermica', 'serie01', 'codice01', 'serie10', 'codice10', 'binarioscorrevole', 'variante'],
    mappa: r => {
      const tutti: { serie: string | null; codice: string | null }[] = []
      for (let i = 1; i <= 10; i++) {
        const n = String(i).padStart(2, '0')
        tutti.push({ serie: testo(r[`serie${n}`]), codice: testo(r[`codice${n}`]) })
      }
      let ultimo = -1
      tutti.forEach((p, i) => { if (p.serie !== null || p.codice !== null) ultimo = i })
      return {
        fp_id: id(r.pkid),
        uf: numero(r.trasmittanzatermica),
        profili: tutti.slice(0, ultimo + 1),
        binario: numero(r.binarioscorrevole) ?? 0,
        variante: testo(r.variante),
        dati: compatta(r),
      }
    },
  },
  {
    // Psi del bordo del vetro: materiale del serramento x basso emissivo x canalina calda (intercalare).
    mysql: 'trasmlinearevetri',
    supabase: 'fp_psi_vetri',
    sql: 'select * from trasmlinearevetri order by pkid',
    colonne: ['pkid', 'idmateriale', 'bassoemissivo', 'intercalare', 'trasmlineare'],
    mappa: r => ({
      fp_id: id(r.pkid), materiale: numero(r.idmateriale), basso_emissivo: flag(r.bassoemissivo),
      canalina_calda: flag(r.intercalare), psi: numero(r.trasmlineare), dati: compatta(r),
    }),
  },
  {
    // Comuni con zona climatica (proposta della zona dal cantiere; i limiti NON vengono da FP PRO).
    mysql: 'trasmtermica_comuni',
    supabase: 'fp_comuni_zone',
    sql: 'select * from trasmtermica_comuni order by pkid',
    colonne: ['pkid', 'provid', 'comune', 'zona', 'gradigiorno'],
    mappa: r => ({
      fp_id: id(r.pkid), comune: testo(r.comune), provincia_fp_id: numero(r.provid), zona: testo(r.zona),
      gradi_giorno: numero(r.gradigiorno), dati: compatta(r),
    }),
  },
]

/**
 * Controlla la sorgente PRIMA di scrivere: se manca una colonna (aggiornamento di
 * FP PRO) o la tabella e' vuota (FP PRO chiuso, archivio sbagliato) restituisce il
 * messaggio d'errore e la sincronizzazione non tocca niente.
 */
export function verificaSorgente(t: TabellaSync, righe: Riga[], colonnePresenti: string[]): string | null {
  const presenti = new Set(colonnePresenti.map(c => c.toLowerCase()))
  const mancanti = t.colonne.filter(c => !presenti.has(c))
  if (mancanti.length > 0) {
    return `FP PRO: nella tabella ${t.mysql} mancano le colonne ${mancanti.join(', ')}. ` +
      'Forse FP PRO e\' stato aggiornato. Sincronizzazione annullata, nessun dato modificato.'
  }
  if (righe.length === 0) {
    return `FP PRO: la tabella ${t.mysql} e' vuota. Sincronizzazione annullata, nessun dato modificato.`
  }
  return null
}

export function aBlocchi<T>(righe: T[], dimensione: number): T[][] {
  const blocchi: T[][] = []
  for (let i = 0; i < righe.length; i += dimensione) blocchi.push(righe.slice(i, i + dimensione))
  return blocchi
}

/** JSON con le chiavi in ordine: stessa riga = stessa stringa. */
function jsonStabile(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonStabile).join(',')}]`
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).sort().map(k => `${JSON.stringify(k)}:${jsonStabile(o[k])}`).join(',')}}`
  }
  return JSON.stringify(v) ?? 'null'
}

/**
 * Impronta di una riga (hash cyrb53 del JSON ordinato). Serve a riscrivere solo le
 * righe cambiate: riscriverle tutte lascerebbe ~100 MB di righe morte a ogni giro.
 * Si confronta solo con la riga dello stesso fp_id, quindi 53 bit bastano.
 */
export function impronta(r: Record<string, unknown>): string {
  const s = jsonStabile(r)
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

export interface RigaEsistente {
  fp_id: number
  impronta: string | null
  presente: boolean
}

/**
 * Confronta le righe lette da FP PRO con quelle gia' in Supabase:
 * - daScrivere: nuove, cambiate, o ricomparse dopo essere state segnate assenti;
 * - daSegnareAssenti: fp_id presenti in Supabase ma spariti da FP PRO.
 */
export function confrontaRighe(
  nuove: RigaFp[],
  esistenti: RigaEsistente[],
): { daScrivere: RigaFp[]; daSegnareAssenti: number[] } {
  const prima = new Map(esistenti.map(e => [e.fp_id, e]))
  const daScrivere = nuove.filter(r => {
    const e = prima.get(r.fp_id)
    return !e || !e.presente || e.impronta !== impronta(r)
  })
  const ora = new Set(nuove.map(r => r.fp_id))
  const daSegnareAssenti = esistenti.filter(e => e.presente && !ora.has(e.fp_id)).map(e => e.fp_id)
  return { daScrivere, daSegnareAssenti }
}

/** Traduce gli errori di connessione al MySQL di FP PRO in un messaggio comprensibile. */
export function spiegaErroreMysql(e: unknown): string {
  const codice = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : ''
  const testoErrore = e instanceof Error ? e.message : String(e)
  if (['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'PROTOCOL_CONNECTION_LOST'].includes(codice)) {
    return 'FP PRO: database MySQL non raggiungibile sul PC (il servizio MySQL56 e\' acceso?). ' +
      `Nessun dato modificato. Dettaglio: ${testoErrore}`
  }
  if (codice === 'ER_ACCESS_DENIED_ERROR' || codice === 'ER_DBACCESS_DENIED_ERROR' || codice === 'ER_BAD_DB_ERROR') {
    return 'FP PRO: il ponte non riesce ad accedere al database con le credenziali salvate ' +
      `(cambiate in FP PRO?). Nessun dato modificato. Dettaglio: ${testoErrore}`
  }
  return `FP PRO: errore leggendo il database: ${testoErrore}`
}

/** La cartella delle strutture deve contenere file: vuota = spostata o non raggiungibile. */
export function verificaCartellaStrutture(cartella: string, file: number): string | null {
  if (file > 0) return null
  return `FP PRO: nessuna struttura .STR trovata in ${cartella} (cartella spostata o non raggiungibile?). ` +
    'Sincronizzazione delle strutture annullata, nessun dato modificato.'
}
