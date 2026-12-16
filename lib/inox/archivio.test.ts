import { describe, expect, it } from 'vitest'
import { articoliDaListino, costoArticolo, collegabileAProfilo, collegabileAVetro, idEdilsider, profiliDisponibili, urlFotoMagazzino, impostazioniDaListino, listinoDaArchivio, overDaTenere } from '@/lib/inox/archivio'
import { listinoIniziale } from '@/lib/inox/listino'
import type { ArticoloInox } from '@/types/inox'

const base = {
  id: 'x', codice: null, codice_esp: null, reparto_esp: null, stato_codice: null, tubo: null, finitura: null, descrizione: '',
  immagine_url: null, um_esp: null, lunghezza_barra_mm: null, prezzo_esp: null, prezzo_at: null, prezzo_errore: false,
  costo_manuale: null, spessore: null, q: null, m: null, ordine: 0,
  fornitore_id: null, fornitore_nome: null, prezzo_catalogo: null, um_catalogo: null, fuori_catalogo: false,
} as Omit<ArticoloInox, 'tipo'>
const prof = (o: Partial<ArticoloInox>) => ({ ...base, tipo: 'profilo', tubo: '40x40x2', finitura: 'sat', ...o }) as ArticoloInox
const conId = (a: Omit<ArticoloInox, 'id'>[]) => a.map((x, i) => ({ ...x, id: String(i) }) as ArticoloInox)

describe('costoArticolo', () => {
  it('proposto = nessun prezzo; confermato = €/m; manuale vince', () => {
    expect(costoArticolo(prof({ codice_esp: 'A', stato_codice: 'proposto', prezzo_esp: 48, um_esp: 'BR' }))).toBeNull()
    expect(costoArticolo(prof({ codice_esp: 'A', stato_codice: 'confermato', prezzo_esp: 48, um_esp: 'BR', lunghezza_barra_mm: 6000 }))).toBe(8)
    expect(costoArticolo(prof({ codice_esp: 'A', stato_codice: 'confermato', prezzo_esp: 48, um_esp: 'BR', costo_manuale: 9 }))).toBe(9)
    expect(costoArticolo({ ...base, tipo: 'accessorio', codice_esp: 'C', stato_codice: 'confermato', prezzo_esp: 12.5 } as ArticoloInox)).toBe(12.5)
    expect(costoArticolo({ ...base, tipo: 'accessorio', codice_esp: 'C', stato_codice: 'confermato', prezzo_esp: null } as ArticoloInox)).toBeNull()
  })
})

describe('listinoDaArchivio', () => {
  it('solo i prezzi buoni entrano; accessori, vetri e spessori', () => {
    const l = listinoDaArchivio(impostazioniDaListino(listinoIniziale()), [
      prof({ codice_esp: 'A', stato_codice: 'confermato', prezzo_esp: 48, um_esp: 'BR', lunghezza_barra_mm: 6000 }),
      prof({ tubo: '20x20x2', codice_esp: 'B', stato_codice: 'proposto', prezzo_esp: 30, um_esp: 'BR' }),
      { ...base, tipo: 'accessorio', descrizione: 'Cerniera', codice_esp: 'ACP 5007', stato_codice: 'confermato', prezzo_esp: 12.5, q: 2, m: 'a' } as ArticoloInox,
      { ...base, tipo: 'vetro', descrizione: '55.1', spessore: 11.52, costo_manuale: 52 } as ArticoloInox,
    ])
    expect(l.prices.over).toEqual({ '40x40x2|sat': 8 })
    expect(l.acc).toEqual([{ c: 'ACP 5007', d: 'Cerniera', q: 2, m: 'a', p: 12.5 }])
    expect(l.vetri).toEqual({ '55.1': 52 })
    expect(l.spessori).toEqual({ '55.1': 11.52 })
    expect(l.prices.kg).toEqual(listinoIniziale().prices.kg)
  })
  it('dal listino di oggi e ritorno: stessi prezzi e codici', () => {
    const vecchio = listinoIniziale()
    vecchio.prices.over['40x40x2|sat'] = 9.8
    const ritorno = listinoDaArchivio(impostazioniDaListino(vecchio), conId(articoliDaListino(vecchio)))
    expect(ritorno.prices.over).toEqual(vecchio.prices.over)
    expect(ritorno.acc.map(a => [a.c, a.d, a.q, a.m, a.p])).toEqual(vecchio.acc.map(a => [a.c, a.d, a.q, a.m, a.p]))
    expect(ritorno.vetri).toEqual(vecchio.vetri)
    expect(ritorno.cut).toEqual(vecchio.cut)
    expect(ritorno.prices.gasket).toBe(vecchio.prices.gasket)
  })
  it('i codici del vecchio listino non diventano collegamenti ESP', () => {
    const a = articoliDaListino(listinoIniziale())
    expect(a.every(x => x.codice_esp === null && x.stato_codice === null)).toBe(true)
  })
})

describe('overDaTenere', () => {
  it('tiene solo i €/m scritti nella vetrina, non quelli venuti dal listino', () => {
    expect(overDaTenere({ 'a|sat': 8, 'b|sat': 5 }, {}, { 'a|sat': 8, 'b|sat': 6, 'c|sat': 7 })).toEqual({ 'b|sat': 6, 'c|sat': 7 })
  })
  it('dopo un aggiornamento interrotto: i valori già uguali al listino nuovo non diventano «scritti a mano»', () => {
    expect(overDaTenere({ 'a|sat': 8 }, { 'a|sat': 9 }, { 'a|sat': 9, 'c|sat': 7 })).toEqual({ 'c|sat': 7 })
  })
})

describe('vetri senza prezzo', () => {
  it('restano tipi scelti (spessore) ma non entrano nei prezzi', () => {
    const l = listinoDaArchivio(impostazioniDaListino(listinoIniziale()), [
      { ...base, tipo: 'vetro', descrizione: 'Nuovo', spessore: 8, costo_manuale: null } as ArticoloInox,
      { ...base, tipo: 'vetro', descrizione: 'Senza nulla', spessore: null, costo_manuale: null } as ArticoloInox,
    ])
    expect(l.vetri).toEqual({})
    expect(l.spessori).toEqual({ Nuovo: 8, 'Senza nulla': 0 })
  })
})

describe('collegabileAProfilo', () => {
  it('solo unità a barra o a metro', () => {
    expect(collegabileAProfilo('BR')).toBe(true)
    expect(collegabileAProfilo('ml')).toBe(true)
    expect(collegabileAProfilo('ACC. PEZZO')).toBe(false)
    expect(collegabileAProfilo(null)).toBe(false)
  })
})

describe('costoArticolo con altro fornitore', () => {
  const acc = (o: Partial<ArticoloInox>) => ({ ...base, tipo: 'accessorio', fornitore_id: 'f', codice: 'X1', ...o }) as ArticoloInox
  it('prezzo del Magazzino; il costo a mano vince; fuori catalogo = nessuno', () => {
    expect(costoArticolo(acc({ prezzo_catalogo: 4.5 }))).toBe(4.5)
    expect(costoArticolo(acc({ prezzo_catalogo: 4.5, costo_manuale: 3 }))).toBe(3)
    expect(costoArticolo(acc({ prezzo_catalogo: null }))).toBeNull()
    expect(costoArticolo(acc({ prezzo_catalogo: 4.5, fuori_catalogo: true }))).toBeNull()
  })
  it('profilo a barra: €/m dalla lunghezza della barra', () => {
    expect(costoArticolo(prof({ fornitore_id: 'f', codice: 'P', prezzo_catalogo: 30, um_catalogo: 'BR', lunghezza_barra_mm: 6000 }))).toBe(5)
    expect(costoArticolo(prof({ fornitore_id: 'f', codice: 'P', prezzo_catalogo: 7, um_catalogo: 'ML' }))).toBe(7)
  })
})

describe('idEdilsider', () => {
  it('il fornitore col nome Edilsider, altrimenti null', () => {
    expect(idEdilsider([{ id: 'a', nome: 'CAME' }, { id: 'b', nome: 'Edilsider SpA' }])).toBe('b')
    expect(idEdilsider([{ id: 'a', nome: 'CAME' }])).toBeNull()
  })
})

describe('urlFotoMagazzino', () => {
  it('percorso del bucket magazzino → URL pubblico; URL e vuoti restano', () => {
    expect(urlFotoMagazzino('org/a.jpg', 'https://x.supabase.co')).toBe('https://x.supabase.co/storage/v1/object/public/magazzino/org/a.jpg')
    expect(urlFotoMagazzino('https://esp/a.jpg', 'https://x.supabase.co')).toBe('https://esp/a.jpg')
    expect(urlFotoMagazzino(null, 'https://x.supabase.co')).toBeNull()
  })
})

describe('collegabileAVetro', () => {
  it('solo articoli venduti a m²', () => {
    expect(collegabileAVetro('MQ')).toBe(true); expect(collegabileAVetro('m2')).toBe(true)
    expect(collegabileAVetro('PZ')).toBe(false); expect(collegabileAVetro(null)).toBe(false)
  })
})

describe('profiliDisponibili e listino a 5 finiture', () => {
  it('chiavi tubo|finitura dei soli profili', () => {
    const s = profiliDisponibili([
      { tipo: 'profilo', tubo: '40x40x2', finitura: 'sat' }, { tipo: 'profilo', tubo: '40x40x2', finitura: 'nero' },
      { tipo: 'vetro', tubo: null, finitura: null },
    ])
    expect([...s]).toEqual(['40x40x2|sat', '40x40x2|nero'])
  })
  it('il listino vecchio diventa archivio anche con finiture nuove', () => {
    const l = listinoIniziale(); l.prices.over = { '40x40x2|lucido': 12, '40x40x2|xx': 3 }
    expect(articoliDaListino(l).filter(a => a.tipo === 'profilo').map(a => a.finitura)).toEqual(['lucido'])
  })
})

describe('descrizioneProfilo', () => {
  it('sigla e nome della finitura', async () => {
    const { descrizioneProfilo } = await import('@/lib/inox/archivio')
    expect(descrizioneProfilo('40x20x2', 'lucido')).toBe('40x20x2.L lucido')
    expect(descrizioneProfilo('50x10x1.5', 'nero')).toBe('50x10x1,5.N nero')
  })
})
