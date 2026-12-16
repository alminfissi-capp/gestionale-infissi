import { describe, expect, it } from 'vitest'
import { costoAlMetro, filtroRicercaEsp, prezzoEspValido, leggiTubolare, proposteTubi, tuboDelMotore } from '@/lib/inox/esp'
import { codiceDelMateriale, validaNuovoCodice } from '@/lib/inox/esp'

describe('leggiTubolare', () => {
  it('quadro grezzo e rettangolo satinato con virgola', () => {
    expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.')).toEqual({ forma: 'quadro', a: 20, b: 20, s: 2, finitura: 'grezzo', lunghezzaMm: 6000 })
    expect(leggiTubolare('TUBOLARE RETTANGOLO INOX AISI 304 SATINATO 25X15X1,5MM. LUNGHEZZA 6000MM.')).toMatchObject({ forma: 'rettangolo', a: 25, b: 15, s: 1.5, finitura: 'sat' })
  })
  it('tondi e senza spessore: nessuna lettura; il lucido ora si legge (spec 2026-12-13 materiali)', () => {
    expect(leggiTubolare('TUBOLARE TONDO INOX AISI 304 SATINATO DIAMETRO 42X1,5MM. LUNGHEZZA 6000MM.')).toBeNull()
    expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 LUCIDO 20X20X1,5MM. LUNGHEZZA 6000MM.')).toMatchObject({ finitura: 'lucido', s: 1.5 })
    expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 GREZZO 40X40MM.')).toBeNull()
    expect(leggiTubolare('CERNIERA INOX')).toBeNull()
  })
  it('senza lunghezza: 6000', () => {
    expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM.')?.lunghezzaMm).toBe(6000)
  })
})

describe('tuboDelMotore', () => {
  it('lato lungo prima, decimale col punto, solo misure del motore', () => {
    expect(tuboDelMotore({ forma: 'rettangolo', a: 15, b: 25, s: 1.5, finitura: 'sat', lunghezzaMm: 6000 })).toBe('25x15x1.5')
    expect(tuboDelMotore({ forma: 'quadro', a: 40, b: 40, s: 2, finitura: 'sat', lunghezzaMm: 6000 })).toBe('40x40x2')
    expect(tuboDelMotore({ forma: 'quadro', a: 13, b: 13, s: 1, finitura: 'sat', lunghezzaMm: 6000 })).toBeNull()
  })
})

describe('costoAlMetro', () => {
  it('barra, metro, altro', () => {
    expect(costoAlMetro(48, 'BR', 6000)).toBe(8)
    expect(costoAlMetro(48, 'BR', null)).toBe(8)
    expect(costoAlMetro(48, 'BR', 3000)).toBe(16)
    expect(costoAlMetro(7.5, 'ML', 6000)).toBe(7.5)
    expect(costoAlMetro(null, 'BR', 6000)).toBeNull()
    expect(costoAlMetro(5, 'PZ', null)).toBeNull()
    expect(costoAlMetro(5, null, null)).toBeNull()
  })
})

describe('proposteTubi', () => {
  const cat = [
    { codice: 'AI4TQ202_PVC', descrizione: 'TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
    { codice: 'AI4TQ202', descrizione: 'TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
    { codice: 'AI4TQS202', descrizione: 'TUBOLARE QUADRO INOX AISI 304 SATINATO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
    { codice: 'AI4TTS421,5', descrizione: 'TUBOLARE TONDO INOX AISI 304 SATINATO DIAMETRO 42X1,5MM. LUNGHEZZA 6000MM.', reparto: 5 },
  ]
  it('una sola proposta per tubo e finitura, niente _PVC né tondi', () => {
    const p = proposteTubi(cat, [])
    expect(p.map(x => x.codice)).toEqual(['AI4TQ202', 'AI4TQS202'])
    expect(p[0]).toMatchObject({ tubo: '20x20x2', finitura: 'grezzo', reparto: 5, lunghezzaMm: 6000 })
  })
  it('salta i tubi già collegati; a quelli senza codice propone aggiornando la riga', () => {
    expect(proposteTubi(cat, [{ id: 'r1', tubo: '20x20x2', finitura: 'sat', codice_esp: 'X' }]).map(x => x.codice)).toEqual(['AI4TQ202'])
    const p = proposteTubi(cat, [{ id: 'r1', tubo: '20x20x2', finitura: 'sat', codice_esp: null }])
    expect(p.find(x => x.codice === 'AI4TQS202')?.id).toBe('r1')
    expect(p.find(x => x.codice === 'AI4TQ202')?.id).toBeNull()
  })
  it("mai l'AISI 316 al posto del 304", () => {
    const c = [{ codice: 'A0', descrizione: 'TUBOLARE QUADRO INOX AISI 316 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 }, cat[1]]
    expect(proposteTubi(c, []).map(x => x.codice)).toEqual(['AI4TQ202'])
  })
})

describe('filtroRicercaEsp', () => {
  it('tiene la virgola dei codici, toglie i caratteri che rompono il filtro', () => {
    expect(filtroRicercaEsp('AI4TRS50201,5')).toBe('codice.ilike."%AI4TRS50201,5%",descrizione.ilike."%AI4TRS50201,5%"')
    expect(filtroRicercaEsp(' cer"niera\ 50% ')).toBe('codice.ilike."%cer%niera%50%",descrizione.ilike."%cer%niera%50%"')
    expect(filtroRicercaEsp('cerniera inox')).toBe('codice.ilike."%cerniera%inox%",descrizione.ilike."%cerniera%inox%"')
    expect(filtroRicercaEsp('AI4TQ202_PVC')).toContain('%AI4TQ202_PVC%')
    expect(filtroRicercaEsp('  ')).toBeNull()
  })
})

describe('prezzoEspValido', () => {
  const ora = new Date('2026-12-13T12:00:00Z').getTime()
  it('fresco o dalla cache recente: buono; cache scaduta (ESP giù): non buono', () => {
    expect(prezzoEspValido({ prezzo: 48, da_cache: false, fetched_at: '2026-12-13T11:59:00Z' }, ora)).toBe(true)
    expect(prezzoEspValido({ prezzo: 48, da_cache: true, fetched_at: '2026-12-13T02:00:00Z' }, ora)).toBe(true)
    expect(prezzoEspValido({ prezzo: 48, da_cache: true, fetched_at: '2026-12-12T20:00:00Z' }, ora)).toBe(false)
    expect(prezzoEspValido({ prezzo: null, da_cache: false, fetched_at: '2026-12-13T11:59:00Z' }, ora)).toBe(false)
    expect(prezzoEspValido({ prezzo: 0, da_cache: false, fetched_at: '2026-12-13T11:59:00Z' }, ora)).toBe(false)
    expect(prezzoEspValido(null, ora)).toBe(false)
  })
})

describe('validaNuovoCodice', () => {
  const ok = { codice: 'C-1', descrizione: 'Cerniera', um: 'PZ', lunghezzaBarraMm: null, prezzo: 4 }
  it('caso buono = null; ogni campo sbagliato = messaggio', () => {
    expect(validaNuovoCodice(ok)).toBeNull()
    expect(validaNuovoCodice({ ...ok, prezzo: null })).toBeNull()
    expect(validaNuovoCodice({ ...ok, codice: '  ' })).toMatch(/codice/i)
    expect(validaNuovoCodice({ ...ok, descrizione: '' })).toMatch(/descrizione/i)
    expect(validaNuovoCodice({ ...ok, um: 'KG' })).toMatch(/unit/i)
    expect(validaNuovoCodice({ ...ok, um: 'BR', lunghezzaBarraMm: null })).toMatch(/lunghezza/i)
    expect(validaNuovoCodice({ ...ok, um: 'BR', lunghezzaBarraMm: 6000 })).toBeNull()
    expect(validaNuovoCodice({ ...ok, prezzo: -1 })).toMatch(/prezzo/i)
  })
})

describe('proposteTubi con altri fornitori', () => {
  it('un profilo collegato a un altro fornitore non riceve proposte ESP', () => {
    const catalogo = [{ codice: 'AI4TQS40,2', descrizione: 'TUBOLARE QUADRO INOX AISI 304 SATINATO 40X40X2MM. LUNGHEZZA 6000MM.', reparto: 5 }]
    const libero = proposteTubi(catalogo, [{ id: 'r', tubo: '40x40x2', finitura: 'sat', codice_esp: null }])
    expect(libero.length).toBe(1)
    expect(proposteTubi(catalogo, [{ id: 'r', tubo: '40x40x2', finitura: 'sat', codice_esp: null, fornitore_id: 'came' }])).toEqual([])
  })
})

describe('tubolari di ferro e inox lucido', () => {
  it('ferro nero e zincato: misura prima della finitura, maiuscole e trattini variabili', () => {
    expect(leggiTubolare('TUBOLARE QUADRO 40X40X2MM. NERO S235J2H LUNGHEZZA 6000MM.')).toMatchObject({ forma: 'quadro', a: 40, b: 40, s: 2, finitura: 'nero', lunghezzaMm: 6000 })
    expect(leggiTubolare('TUBOLARE RETTangolo 40X10X1,5 mm. NERO - S235J2H - LUNGHEZZA 6000 MM.')).toMatchObject({ a: 40, b: 10, s: 1.5, finitura: 'nero' })
    expect(leggiTubolare('TUBOLARE QUADRO 30X30X1,5MM. ZINCATO DX51D+Z LUNGHEZZA 6000MM.')).toMatchObject({ s: 1.5, finitura: 'zincato' })
    expect(leggiTubolare('TUBOLARE RETTANGOLO INOX AISI 304 LUCIDO 40X20X1,5MM. LUNGHEZZA 6000MM.')).toMatchObject({ a: 40, b: 20, s: 1.5, finitura: 'lucido' })
    expect(leggiTubolare('TUBOLARE QUADRO DI COLLEGAMENTO CERNIERA - PILASTRO DIMENSIONI 40X40MM SPESSORE 3MM')).toBeNull()
  })
  it('proposte ferro: solo nero/zincato con spessore 1,5 2 3; proposte inox: niente ferro', () => {
    const catalogo = [
      { codice: 'TQN402', descrizione: 'TUBOLARE QUADRO 40X40X2MM. NERO S235J2H LUNGHEZZA 6000MM.', reparto: 2 },
      { codice: 'TQNS404', descrizione: 'TUBOLARE QUADRO 40X40X4 MM. NERO S355J2H LUNGHEZZA 6000 MM.', reparto: 2 },
      { codice: 'AI4TQS402', descrizione: 'TUBOLARE QUADRO INOX AISI 304 SATINATO 40X40X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
    ]
    expect(proposteTubi(catalogo, [], 'ferro').map(p => `${p.tubo}|${p.finitura}`)).toEqual(['40x40x2|nero'])
    expect(proposteTubi(catalogo, [], 'inox').map(p => `${p.tubo}|${p.finitura}`)).toEqual(['40x40x2|sat'])
  })
})

describe('descrizioni reali ESP del ferro (reparto 2)', () => {
  it('nero/zincato con trattini, punto attaccato, grado prima del colore', () => {
    expect(leggiTubolare('TUBOLARE RETTANGOLO 40X20X2 MM. NERO - S235J2H - LUNGHEZZA 6000 MM.')).toMatchObject({ a: 40, b: 20, s: 2, finitura: 'nero' })
    expect(leggiTubolare('TUBOLARE QUADRO 30X30X1,5MM. ZINCATO DX51D+Z LUNGHEZZA 6000MM.')).toMatchObject({ a: 30, b: 30, s: 1.5, finitura: 'zincato' })
    expect(leggiTubolare('TUBOLARE RETTANGOLO 40X20X2MM.NERO S235J2H LUNGHEZZA 6000MM.')).toMatchObject({ finitura: 'nero' })
    expect(leggiTubolare('TUBOLARE QUADRO 40X40X3MM. S235J2 NERO LUNGHEZZA 6000MM.')).toMatchObject({ a: 40, s: 3, finitura: 'nero' })
  })
  it('corten e tondi: nessuna lettura', () => {
    expect(leggiTubolare('TUBOLARE RETTANGOLO ACCIAIO CORTEN 40X20X2MM.S355JOWPH LUNGHEZZA 6000MM.')).toBeNull()
  })
})

describe('codiceDelMateriale', () => {
  it('un tubo ESP di ferro non va su un profilo inox e viceversa; descrizione illeggibile = va bene', () => {
    expect(codiceDelMateriale('TUBOLARE QUADRO 40X40X2MM. NERO S235J2H LUNGHEZZA 6000MM.', 'sat')).toBe(false)
    expect(codiceDelMateriale('TUBOLARE QUADRO 40X40X2MM. NERO S235J2H LUNGHEZZA 6000MM.', 'zincato')).toBe(true)
    expect(codiceDelMateriale('TUBOLARE QUADRO INOX AISI 304 SATINATO 40X40X2MM. LUNGHEZZA 6000MM.', 'nero')).toBe(false)
    expect(codiceDelMateriale('TUBOLARE QUADRO INOX AISI 304 LUCIDO 40X40X2MM. LUNGHEZZA 6000MM.', 'grezzo')).toBe(true)
    expect(codiceDelMateriale('Tubo speciale fornitore X', 'nero')).toBe(true)
  })
})
