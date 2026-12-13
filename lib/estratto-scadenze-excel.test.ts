import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { creaExcelEstratto } from '@/lib/estratto-scadenze-excel'
import { totaliEstratto, type FiltriEstratto, type RigaEstratto } from '@/lib/estratto-scadenze'

// PNG 1x1 trasparente
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const f: FiltriEstratto = { dal: '2026-01-01', al: '2026-12-31', categorie: ['assegno'], stato: 'tutte', annullate: true, daProgrammare: false }
const righe: RigaEstratto[] = [
  { id: 'a', data: '2026-03-15', fornitore: 'Rossi srl', descrizione: 'Assegno', rata: 'rata 3 di 12', categoria: 'assegno', conto: 'Intesa',
    importo: 1200, stato: 'pagata', allegato: 'p/a.jpg',
    fatture: [{ tipo: 'fattura', numero: '45', data: '2026-02-02', quota: 1200, stato: 'pagata' }] },
  { id: 'b', data: '2026-04-01', fornitore: 'Bianchi', descrizione: '', rata: null, categoria: 'assegno', conto: null,
    importo: 999, stato: 'annullata', allegato: null, fatture: [] },
]

describe('creaExcelEstratto', () => {
  it('righe, numeri veri, miniatura, totali senza annullate', async () => {
    const buf = await creaExcelEstratto(righe, totaliEstratto(righe), f, { 'p/a.jpg': PNG })
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer)
    const ws = wb.worksheets[0]
    const testi = ws.getSheetValues().flat().filter(v => typeof v === 'string') as string[]
    expect(testi).toEqual(expect.arrayContaining(['Data', 'Fornitore', 'Importo', 'Fatture collegate', 'Rossi srl', 'Annullata']))
    expect(testi.some(t => t.includes('Fatt. 45 del 02/02/2026'))).toBe(true)
    const importi = ws.getSheetValues().flatMap(r => (Array.isArray(r) ? r : [])).filter(v => v === 1200 || v === 999)
    expect(importi).toEqual(expect.arrayContaining([1200, 999]))
    expect(ws.getImages()).toHaveLength(1)
    // riga del totale generale: 1200 (l'annullata non conta)
    const tot = ws.getSheetValues().find(r => Array.isArray(r) && r[5] === 'Totale')
    expect(tot).toContain(1200)
    expect(tot).not.toContain(2199)
  })
  it('riga con immagine e molte fatture: alta abbastanza per il testo', async () => {
    const fatture = Array.from({ length: 8 }, (_, i) => ({ tipo: 'fattura' as const, numero: String(i), data: '2026-02-02', quota: 10, stato: 'pagata' as const }))
    const r = [{ ...righe[0], fatture }]
    const buf = await creaExcelEstratto(r, totaliEstratto(r), f, { 'p/a.jpg': PNG })
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer)
    const ws = wb.worksheets[0]
    let riga = 0
    ws.eachRow((row, n) => { if (row.getCell(2).value === 'Rossi srl') riga = n })
    expect(ws.getRow(riga).height).toBeGreaterThanOrEqual(8 * 13)
  })
})
