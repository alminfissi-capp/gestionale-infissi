import { describe, expect, it } from 'vitest'
import {
  TABELLE_SYNC, aBlocchi, compatta, confrontaRighe, flag, impronta, numero, spiegaErroreMysql, testo, verificaCartellaStrutture, verificaSorgente,
  type TabellaSync,
} from './sync-tabelle'

const tabella = (nome: string): TabellaSync => {
  const t = TABELLE_SYNC.find(x => x.supabase === nome)
  if (!t) throw new Error(`tabella ${nome} non trovata`)
  return t
}

describe('conversioni', () => {
  it('numero legge i decimali di mysql2 (stringhe) e scarta il vuoto', () => {
    expect(numero('374.4250')).toBe(374.425)
    expect(numero(2.148)).toBe(2.148)
    expect(numero('0.0000')).toBe(0)
    expect(numero(null)).toBeNull()
    expect(numero('')).toBeNull()
    expect(numero('abc')).toBeNull()
  })
  it('testo toglie gli spazi e trasforma il vuoto in null', () => {
    expect(testo('  TT8002 ')).toBe('TT8002')
    expect(testo('')).toBeNull()
    expect(testo(null)).toBeNull()
  })
  it('flag: in FP PRO "vero" puo\' essere 1 o -1', () => {
    expect(flag(1)).toBe(true)
    expect(flag(-1)).toBe(true)
    expect(flag(0)).toBe(false)
    expect(flag(null)).toBe(false)
  })
  it('compatta toglie null e stringhe vuote, converte le date, scarta i binari', () => {
    const d = new Date('2025-08-06T17:43:08.000Z')
    expect(compatta({ a: 1, b: null, c: '', d, e: Buffer.from('x'), f: 0 }))
      .toEqual({ a: 1, d: '2025-08-06T17:43:08.000Z', f: 0 })
  })
})

describe('mappature', () => {
  it('ci sono le 22 tabelle, in ordine', () => {
    expect(TABELLE_SYNC.map(t => t.supabase)).toEqual([
      'fp_serie', 'fp_profili', 'fp_profili_costi', 'fp_colori', 'fp_accessori',
      'fp_accessori_costi', 'fp_vetri', 'fp_kit', 'fp_kit_righe',
      'fp_config_prev', 'fp_barre', 'fp_pannelli', 'fp_profili_componenti', 'fp_scarti',
      'fp_kit_righe_serie', 'fp_accessori_collegati', 'fp_kit_gruppi',
      'fp_fissaggi', 'fp_serie_fissaggi',
      'fp_trasmittanze_incroci', 'fp_psi_vetri', 'fp_comuni_zone',
    ])
  })

  it('incrocio di profili: Uf e coppie serie/codice fino all ultima non vuota', () => {
    expect(tabella('fp_trasmittanze_incroci').mappa({
      pkid: 25, trasmittanzatermica: 1.6, serie01: 'AL_62UP', codice01: 'UP61810', serie02: 'AL_62UP', codice02: 'UP61851',
      serie03: '', codice03: null, binarioscorrevole: 0, variante: null,
    })).toMatchObject({
      fp_id: 25, uf: 1.6, binario: 0, variante: null,
      profili: [{ serie: 'AL_62UP', codice: 'UP61810' }, { serie: 'AL_62UP', codice: 'UP61851' }],
    })
  })

  it('incrocio di serie: un profilo con codice vuoto', () => {
    expect(tabella('fp_trasmittanze_incroci').mappa({ pkid: 12570, trasmittanzatermica: 2.7, serie01: 'AL_50PLU', codice01: '', binarioscorrevole: 0 }))
      .toMatchObject({ fp_id: 12570, uf: 2.7, profili: [{ serie: 'AL_50PLU', codice: null }], binario: 0 })
  })

  it('Psi del vetro per materiale, basso emissivo e canalina calda', () => {
    expect(tabella('fp_psi_vetri').mappa({ pkid: 7, idmateriale: 2, bassoemissivo: 1, intercalare: 0, trasmlineare: 0.11 }))
      .toMatchObject({ fp_id: 7, materiale: 2, basso_emissivo: true, canalina_calda: false, psi: 0.11 })
  })

  it('comune con zona climatica e gradi giorno', () => {
    expect(tabella('fp_comuni_zone').mappa({ pkid: 16054, provid: 6, comune: 'ACCIANO', zona: 'E', gradigiorno: 2362 }))
      .toMatchObject({ fp_id: 16054, comune: 'ACCIANO', provincia_fp_id: 6, zona: 'E', gradi_giorno: 2362 })
  })

  it('fissaggio: squadretta ACP 5008 per pezzo sul telaio UP61802 (filtro squadretta cianfrinare)', () => {
    expect(tabella('fp_fissaggi').mappa({
      pkid: 2134, idprof: 762, idacc: 8205, codice_profilo: 'UP61802', codice_accessorio: 'ACP 5008', serie_profilo: 14,
      num_base: 1, dim_rif: 1, filtro: '07a9bd5b-7d80-47d5-817b-579496084101', tipo: 1, opzionale: 0,
    })).toMatchObject({
      fp_id: 2134, codice_profilo: 'UP61802', codice_accessorio: 'ACP 5008', serie_fp_id: 14,
      quantita: 1, dim_rif: 1, filtro: '07a9bd5b-7d80-47d5-817b-579496084101',
    })
  })

  it('sistema di giunzione della serie: ordine e filtro', () => {
    expect(tabella('fp_serie_fissaggi').mappa({ pkid: 1, id_serie: 14, ordine: 1, tipo: 0, filtro_guid: '07a9bd5b' }))
      .toMatchObject({ fp_id: 1, serie_fp_id: 14, ordine: 1, tipo: 0, filtro: '07a9bd5b' })
  })

  it('profilo TT8002', () => {
    const r = tabella('fp_profili').mappa({
      pkid: 1201, serieid: 12, codice: 'TT8002', descr: 'Telaio 2 binari', kg_ml: 2.148,
      larghezza: 46.7, costo_kg: '0.0000', costo_ml: '0.0000', varlistino: '0.0000',
      tolleranza_estrusione: '0.0000', nome_file_dxf: 'AL_SLIDE\\TT8002B.DXF', perimetro: null,
    })
    expect(r).toMatchObject({
      fp_id: 1201, serie_fp_id: 12, codice: 'TT8002', descrizione: 'Telaio 2 binari',
      kg_ml: 2.148, larghezza: 46.7, costo_kg: 0, file_dxf: 'AL_SLIDE\\TT8002B.DXF',
    })
    expect(r.dati).not.toHaveProperty('perimetro')
  })

  it('costo profilo per colore', () => {
    expect(tabella('fp_profili_costi').mappa({
      pkid: 9, profiloid: 1201, trattsupid: 41, codiceproftrattato: '',
      costo_kg: '9.4400', costo_ml: '0.0000', varlistino: '0.0000',
    })).toMatchObject({ fp_id: 9, profilo_fp_id: 1201, colore_fp_id: 41, codice_trattato: null, costo_kg: 9.44, costo_ml: 0 })
  })

  it('colore: trattamento superficiale', () => {
    expect(tabella('fp_colori').mappa({
      pkid: 56, descr: '19 - RAL 9010C2 CLAS', tipo: 1, costo_kg: '1.2200', costo_ml: '0.0000',
      costomq: '0.0000', isforprof: 1, isforfit: 0, isforglass: 0, rgbortexture: null,
    })).toMatchObject({
      fp_id: 56, descrizione: '19 - RAL 9010C2 CLAS', costo_kg: 1.22,
      per_profili: true, per_accessori: false, per_vetri: false, rgb: null,
    })
  })

  it('accessorio ACP 8012 con il nome della sua serie', () => {
    expect(tabella('fp_accessori').mappa({
      pkid: 79, serieid: 5, codice: 'ACP 8012', descr: 'KIT CHIUSURA UNIVERSALE',
      costo_grezzo: '374.4250', un_vend: 50, confezione: 1, min_fatt: 0, varlistino: '0.0000',
      serie_nome: 'ALSISTEM SLIDE 80/106',
    })).toMatchObject({
      fp_id: 79, serie: 'ALSISTEM SLIDE 80/106', codice: 'ACP 8012',
      prezzo: 374.425, unita_vendita: 50, confezione: 1,
    })
  })

  it('vetro senza prezzo resta con prezzo 0 (la pagina lo segnala)', () => {
    expect(tabella('fp_vetri').mappa({
      pkid: 345, codice: '33.1SAT_15_4', descr: null, costo_grezzo: '0.0000', min_fatt: 0.5,
      spessore: 26, kg_mq: 27.5, varlistino: '0.0000', vetroisolante: 1,
    })).toMatchObject({ fp_id: 345, codice: '33.1SAT_15_4', descrizione: null, prezzo_mq: 0, min_fatt: 0.5, isolante: true })
  })

  it('riga di kit con regola a fasce', () => {
    expect(tabella('fp_kit_righe').mappa({
      iditem: 49550, kitid: 1, tipo: 1, codice: 'MA5605', descr: 'Cerniera a pettine',
      num_base: 2, opzionale: 0, dim_rif: 1, lim_inf_range: 1501, lim_sup_range: 4000,
      step: 0, formulal: '', formulah: '', formular: 'w/2', formuladist: null,
    })).toMatchObject({
      fp_id: 49550, kit_fp_id: 1, codice: 'MA5605', quantita: 2, opzionale: false,
      dim_rif: 1, lim_inf: 1501, lim_sup: 4000, passo: 0, formula_l: null, formula_r: 'w/2',
    })
  })

  it('una riga senza chiave fa fallire (non si inventano id)', () => {
    expect(() => tabella('fp_serie').mappa({ pkid: null, serie: 'X' })).toThrow(/id non valido/)
  })
})

describe('verificaSorgente', () => {
  const t = tabella('fp_vetri')
  const tutte = t.colonne
  it('tutto a posto', () => {
    expect(verificaSorgente(t, [{ pkid: 1 }], tutte)).toBeNull()
  })
  it('tabella vuota: FP PRO chiuso o archivio sbagliato, non si scrive nulla', () => {
    expect(verificaSorgente(t, [], tutte)).toMatch(/vetri.*vuota/)
  })
  it('colonna sparita dopo un aggiornamento di FP PRO', () => {
    const msg = verificaSorgente(t, [{ pkid: 1 }], tutte.filter(c => c !== 'costo_grezzo'))
    expect(msg).toMatch(/vetri/)
    expect(msg).toMatch(/costo_grezzo/)
  })
  it('i nomi di colonna di MySQL possono arrivare in maiuscolo', () => {
    expect(verificaSorgente(t, [{ pkid: 1 }], tutte.map(c => c.toUpperCase()))).toBeNull()
  })
})

describe('aBlocchi', () => {
  it('spezza in blocchi della dimensione data', () => {
    expect(aBlocchi([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(aBlocchi([], 500)).toEqual([])
  })
})

describe('impronta', () => {
  it('non dipende dall\'ordine delle chiavi', () => {
    expect(impronta({ fp_id: 1, b: 2, a: { y: 1, x: [2, 1] }, dati: {} }))
      .toBe(impronta({ a: { x: [2, 1], y: 1 }, dati: {}, fp_id: 1, b: 2 }))
  })
  it('cambia se cambia un valore', () => {
    expect(impronta({ fp_id: 1, prezzo: 1, dati: {} })).not.toBe(impronta({ fp_id: 1, prezzo: 2, dati: {} }))
  })
})

describe('confrontaRighe', () => {
  const r = (fp_id: number, prezzo: number) => ({ fp_id, prezzo, dati: {} })
  const esistente = (fp_id: number, prezzo: number, presente = true) =>
    ({ fp_id, impronta: impronta(r(fp_id, prezzo)), presente })

  it('scrive solo righe nuove o cambiate, salta quelle uguali', () => {
    const { daScrivere, daSegnareAssenti } = confrontaRighe(
      [r(1, 10), r(2, 20), r(3, 30)],
      [esistente(1, 10), esistente(2, 99)],
    )
    expect(daScrivere.map(x => x.fp_id)).toEqual([2, 3])
    expect(daSegnareAssenti).toEqual([])
  })
  it('una riga sparita da FP PRO va segnata assente, una gia\' assente no', () => {
    const { daScrivere, daSegnareAssenti } = confrontaRighe(
      [r(1, 10)],
      [esistente(1, 10), esistente(2, 20), esistente(3, 30, false)],
    )
    expect(daScrivere).toEqual([])
    expect(daSegnareAssenti).toEqual([2])
  })
  it('una riga ricomparsa uguale a prima va riscritta per tornare presente', () => {
    const { daScrivere } = confrontaRighe([r(3, 30)], [esistente(3, 30, false)])
    expect(daScrivere.map(x => x.fp_id)).toEqual([3])
  })
})

describe('spiegaErroreMysql', () => {
  it('MySQL spento: messaggio comprensibile', () => {
    const e = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3306'), { code: 'ECONNREFUSED' })
    const msg = spiegaErroreMysql(e)
    expect(msg).toMatch(/non raggiungibile/)
    expect(msg).toMatch(/MySQL56/)
  })
  it('password cambiata: si parla di credenziali', () => {
    const e = Object.assign(new Error('Access denied for user'), { code: 'ER_ACCESS_DENIED_ERROR' })
    expect(spiegaErroreMysql(e)).toMatch(/credenziali/)
  })
  it('altri errori: prefisso FP PRO e messaggio originale', () => {
    expect(spiegaErroreMysql(new Error('boh'))).toBe('FP PRO: errore leggendo il database: boh')
  })
})

describe('verificaCartellaStrutture', () => {
  it('cartella con file: ok', () => expect(verificaCartellaStrutture('C:\\FP_PRO\\STR', 4661)).toBeNull())
  it('cartella vuota o non trovata: si ferma senza toccare nulla', () => {
    const msg = verificaCartellaStrutture('C:\\FP_PRO\\STR', 0)
    expect(msg).toMatch(/C:\\FP_PRO\\STR/)
    expect(msg).toMatch(/nessun dato modificato/i)
  })
})

describe('tabelle della fase 4', () => {
  it('profilo di calcolo ALM2026', () => {
    expect(tabella('fp_config_prev').mappa({
      pkid: 2, nome: 'ALM2026', spesegen: '0.0500', utile: '0.4000', provvigione: '0.0300', costotaglio: '30.0000',
      costolav: '30.0000', costomont: '30.0000', costoassemblaggio: 30, costoposa: '50.0000', imballo: '0.0100',
      viaggio: '0.0100', matvari: '0.0100', altro: '0.0100',
    })).toMatchObject({ fp_id: 2, nome: 'ALM2026', spese_generali: 0.05, utile: 0.4, provvigione: 0.03, costo_posa: 50, altro: 0.01 })
  })
  it('scarto per codice con chiave numerica stabile', () => {
    const a = tabella('fp_scarti').mappa({ codice: 'TT8002', frontwaste: 30, endwaste: 30 })
    const b = tabella('fp_scarti').mappa({ codice: 'TT8002', frontwaste: 30, endwaste: 30 })
    expect(a.fp_id).toBe(b.fp_id)
    expect(a.fp_id).toBeGreaterThan(0)
    expect(a).toMatchObject({ codice: 'TT8002', testa: 30, coda: 30 })
  })
  it('componente di un profilo composto', () => {
    expect(tabella('fp_profili_componenti').mappa({ pkid: 7, profcompostoid: 1739, profcomponenteid: 1756, master: 0, type: 4, offset: 42 }))
      .toMatchObject({ fp_id: 7, composto_fp_id: 1739, componente_fp_id: 1756, principale: false, tipo: 4, offset_mm: 42 })
  })
  it('barra e pannello', () => {
    expect(tabella('fp_barre').mappa({ pkid: 3, profiloid: 917, lung: 6500 })).toMatchObject({ fp_id: 3, profilo_fp_id: 917, lunghezza: 6500 })
    expect(tabella('fp_pannelli').mappa({ pkid: 5, codice: 'SANDWICH_28', descr: 'Sandwich', costo_grezzo: '161.0000', min_fatt: 0 }))
      .toMatchObject({ fp_id: 5, codice: 'SANDWICH_28', prezzo_mq: 161, min_fatt: 0 })
  })
})

describe('regole degli accessori', () => {
  it('serie a cui vale una riga di kit', () => {
    expect(tabella('fp_kit_righe_serie').mappa({ pkid: 9, iddettagliokit: 64179, serieprof: 'AL_72UP' }))
      .toMatchObject({ fp_id: 9, riga_fp_id: 64179, serie: 'AL_72UP' })
  })
  it('accessorio collegato con i codici', () => {
    expect(tabella('fp_accessori_collegati').mappa({
      pkid: 4, idaccprincipale: 304, idacccollegato: 12, num_base: 6, tipo: 1, opzionale: 0,
      codice_principale: 'CERN_2A_SRM9918N', codice_collegato: 'ACP 9918N', serie_collegato: 'ALSISTEM',
    })).toMatchObject({ fp_id: 4, codice_principale: 'CERN_2A_SRM9918N', codice_collegato: 'ACP 9918N', serie_collegato: 'ALSISTEM', quantita: 6, opzionale: false })
  })
})
