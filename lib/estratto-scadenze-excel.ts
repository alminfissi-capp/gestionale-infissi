// Estratto scadenze in Excel: stesse colonne della stampa, importi e date veri, miniatura dentro la riga.
import ExcelJS from 'exceljs'
import {
  ETICHETTA_CATEGORIA, ETICHETTA_STATO_FILTRO, ETICHETTA_STATO_RIGA, dataIt, testoFattura,
  type FiltriEstratto, type RigaEstratto, type TotaliEstratto,
} from '@/lib/estratto-scadenze'

const FORMATO_EURO = '#,##0.00 [$€-410]'
const ALTEZZA_CON_IMMAGINE = 62 // punti
const ALTEZZA_LINEA = 13 // punti per riga di testo
const MINIATURA = { width: 90, height: 78 } // pixel

const estensione = (b: Buffer): 'png' | 'jpeg' | 'gif' | null =>
  b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b[0] === 0x47 && b[1] === 0x49 ? 'gif' : null

const comeData = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }

/** miniature: percorso allegato → immagine gia' ridotta (PNG/JPEG/GIF); le altre si saltano */
export async function creaExcelEstratto(
  righe: RigaEstratto[], totali: TotaliEstratto, f: FiltriEstratto, miniature: Record<string, Buffer>,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'WinStudio'
  const ws = wb.addWorksheet('Estratto scadenze', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
  ws.columns = [
    { key: 'data', width: 12 }, { key: 'fornitore', width: 26 }, { key: 'descrizione', width: 30 }, { key: 'rata', width: 13 },
    { key: 'tipologia', width: 18 }, { key: 'conto', width: 22 }, { key: 'importo', width: 14 }, { key: 'stato', width: 11 },
    { key: 'fatture', width: 46 }, { key: 'allegato', width: 14 },
  ]

  ws.addRow(['Estratto scadenze']).font = { bold: true, size: 14 }
  ws.addRow([[
    `Dal ${dataIt(f.dal)} al ${dataIt(f.al)}`,
    f.categorie.map(c => ETICHETTA_CATEGORIA[c]).join(', '),
    `stato: ${ETICHETTA_STATO_FILTRO[f.stato].toLowerCase()}`,
    f.annullate ? 'annullate incluse (fuori dai totali)' : null,
    f.daProgrammare ? 'con le scadenze da programmare' : null,
  ].filter(Boolean).join(' · ')])
  ws.addRow([])
  const intestazione = ws.addRow(['Data', 'Fornitore', 'Descrizione', 'Rata', 'Tipologia', 'Conto', 'Importo', 'Stato', 'Fatture collegate', 'Allegato'])
  intestazione.font = { bold: true }
  intestazione.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } } })
  ws.views = [{ state: 'frozen', ySplit: intestazione.number }]

  for (const r of righe) {
    const riga = ws.addRow([
      r.data ? comeData(r.data) : 'Da programmare', r.fornitore, r.descrizione, r.rata ?? '', ETICHETTA_CATEGORIA[r.categoria],
      r.conto ?? '', r.importo, ETICHETTA_STATO_RIGA[r.stato], r.fatture.map(testoFattura).join('\n'), '',
    ])
    riga.alignment = { vertical: 'top', wrapText: true }
    riga.getCell('data').numFmt = 'dd/mm/yyyy'
    riga.getCell('importo').numFmt = FORMATO_EURO
    if (r.stato === 'annullata') riga.getCell('importo').font = { strike: true, color: { argb: 'FF888888' } }
    const img = r.allegato ? miniature[r.allegato] : undefined
    const ext = img ? estensione(img) : null
    if (img && ext) {
      // ExcelJS vuole il Buffer di Node; il tipo dichiarato e' piu' stretto di quello di Node 22+
      const id = wb.addImage({ buffer: img as unknown as ExcelJS.Buffer, extension: ext })
      ws.addImage(id, { tl: { col: 9.05, row: riga.number - 1 + 0.05 }, ext: MINIATURA, editAs: 'oneCell' })
      // Con molte fatture o una descrizione lunga il testo non va tagliato dall'altezza fissa
      const linee = Math.max(r.fatture.length, r.descrizione.split('\n').length, 1)
      riga.height = Math.max(ALTEZZA_CON_IMMAGINE, linee * ALTEZZA_LINEA)
    }
  }

  ws.addRow([])
  const testaTotali = ws.addRow(['', '', '', '', 'Totali', 'N.', 'Pagato', 'Da pagare', 'Totale'])
  testaTotali.font = { bold: true }
  const rigaTotale = (etichetta: string, n: number, pagato: number, daPagare: number, totale: number) => {
    const riga = ws.addRow(['', '', '', '', etichetta, n, pagato, daPagare, totale])
    for (const c of [7, 8, 9]) riga.getCell(c).numFmt = FORMATO_EURO
    return riga
  }
  for (const t of totali.perCategoria) rigaTotale(ETICHETTA_CATEGORIA[t.categoria], t.n, t.pagato, t.daPagare, t.totale)
  rigaTotale('Totale', totali.perCategoria.reduce((a, t) => a + t.n, 0), totali.pagato, totali.daPagare, totali.totale).font = { bold: true }

  return Buffer.from(await wb.xlsx.writeBuffer())
}
