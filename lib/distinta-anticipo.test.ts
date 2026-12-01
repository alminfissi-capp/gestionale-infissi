import { describe, it, expect } from 'vitest'
import { leggiDistinta, riferimentoFattura, lineaPerConto } from './distinta-anticipo'

// Testo estratto con pdf.js dalla distinta Sicilbanca del 28/10/2026 (fattura 110).
const TESTO = "N.Fatt.   STA   Commiss.   %   ANT   Importo   ant.   Importo   fatt.   Scad. \n4380   N   80,000   E   6.704,80   E   10.224,82   27.01.2027\nPillitteri   Davide\nN.FATT.   110   27.10.2026 \nTOTALI   DI   1   FATTURE   E   6.704,80   E   10.224,82\nTOTALE   ANTICIPATO   E   6.704,80 \n-------------------------------------------------------------------------------- \nOPERAZIONE   SUL   CONTO   IN   EURO   22/001021388   A.L.M.   INFISSI   DI   CAPPELLO   ALESSAN\n030   ANTICIPO   S.B.F.   E   6.704,80   D   28.10.2026\nOPERAZIONE   SUL   CONTO   IN   EURO   22/001020175   A.L.M.   INFISSI   DI   CAPPELLO   ALESSAN\n095   ANTICIPO   FATTURE   S.B.F.   E   6.704,80   A   28.10.2026 \nPortafoglio   effetti\nFatture   SBF   da   clienti \nOperazione   al   28.10.2026\ndel   rapporto \n61909   CALTANISSETTA,   28.10.2026\nDistinta   N.   29602/2026   HOME   BANKING   90M9   000110008394   281026   08:29   01 \nWWW \nFIL. 022 \nA.L.M. INFISSI DI CAPPELLO ALESSAND\nRO\nVICOLO DELLA FERROVIA 10\n90147 PALERMO PA \nH0301UV1.S.2026.S PO50OA 65 \n"

const FATTURA_110 = {
  numero: '110', data: '2026-10-27', anno: 2026, cliente: 'Pillitteri Davide',
  importoAnticipato: 6704.8, importoFattura: 10224.82, scadenza: '2027-01-27',
}

describe('leggiDistinta', () => {
  it('legge la distinta Sicilbanca con una fattura', () => {
    expect(leggiDistinta(TESTO)).toEqual({
      dataOperazione: '2026-10-28',
      contoAddebito: '22/001021388',
      fatture: [FATTURA_110],
    })
  })

  it('legge tutte le fatture di una distinta con piu\' fatture', () => {
    const seconda = '4381   N   80,000   E   1.200,00   E   1.830,00   28.02.2027\nRossi   Mario   Srl\nN.FATT.   111   28.10.2026 \n'
    const testo = TESTO.replace('TOTALI   DI', seconda + 'TOTALI   DI')
    const d = leggiDistinta(testo)
    expect(d?.fatture).toEqual([
      FATTURA_110,
      { numero: '111', data: '2026-10-28', anno: 2026, cliente: 'Rossi Mario Srl',
        importoAnticipato: 1200, importoFattura: 1830, scadenza: '2027-02-28' },
    ])
  })

  it('restituisce null per un PDF che non e\' una distinta', () => {
    expect(leggiDistinta('Fattura n. 5 del 01/02/2026 Totale 1.000,00')).toBeNull()
    expect(leggiDistinta('')).toBeNull()
  })
})

describe('riferimentoFattura', () => {
  it('usa il formato gia\' in uso negli anticipi', () => {
    expect(riferimentoFattura(FATTURA_110)).toBe('Fatt. 110/2026 del 27/10/2026')
  })
})

describe('lineaPerConto', () => {
  const linee = [{ id: 'a', nome: 'SICILBANCA (1388)' }, { id: 'b', nome: 'Altra' }]
  it('trova la linea dalle ultime 4 cifre del conto', () => {
    expect(lineaPerConto(linee, '22/001021388')?.id).toBe('a')
  })
  it('null se nessuna linea corrisponde o manca il conto', () => {
    expect(lineaPerConto(linee, '22/001020175')).toBeNull()
    expect(lineaPerConto(linee, null)).toBeNull()
  })
})
