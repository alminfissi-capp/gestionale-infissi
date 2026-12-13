'use client'

// Estratto scadenze A4 orizzontale: una riga per scadenza con fatture collegate e miniatura dell'allegato.
import { Printer, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ETICHETTA_CATEGORIA, ETICHETTA_STATO_FILTRO, ETICHETTA_STATO_RIGA, dataIt, euro, testoFattura,
  type FiltriEstratto, type RigaEstratto, type TotaliEstratto,
} from '@/lib/estratto-scadenze'
import type { Settings } from '@/types/impostazioni'

const COLORE_STATO = { pagata: 'text-green-700', da_pagare: 'text-orange-700', annullata: 'text-gray-500 line-through' } as const

export default function EstrattoScadenzeStampa({ righe, totali, filtri, allegati, settings, logoUrl }: {
  righe: RigaEstratto[]
  totali: TotaliEstratto
  filtri: FiltriEstratto
  allegati: Record<string, string>
  settings: Settings | null
  logoUrl: string | null
}) {
  const tutteLeCategorie = filtri.categorie.length === Object.keys(ETICHETTA_CATEGORIA).length
  const descrizioneFiltri = [
    `Dal ${dataIt(filtri.dal)} al ${dataIt(filtri.al)}`,
    tutteLeCategorie ? 'tutte le tipologie' : filtri.categorie.map(c => ETICHETTA_CATEGORIA[c]).join(', '),
    `stato: ${ETICHETTA_STATO_FILTRO[filtri.stato].toLowerCase()}`,
    filtri.annullate ? 'annullate incluse (fuori dai totali)' : null,
    filtri.daProgrammare ? 'con le scadenze da programmare' : null,
  ].filter(Boolean).join(' · ')

  return (
    <>
      <div className="print:hidden sticky top-0 z-10 flex items-center gap-2 border-b bg-gray-100 px-4 py-3">
        <Button variant="ghost" className="h-11" onClick={() => window.close()}><X className="mr-1.5 h-4 w-4" />Chiudi</Button>
        <p className="flex-1 text-sm text-gray-600">Per il PDF: aspetta che le miniature siano caricate, poi Stampa → «Salva come PDF». Il clic su una miniatura apre l&apos;allegato (vale un&apos;ora).</p>
        <Button className="h-11" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" />Stampa</Button>
      </div>

      <div className="bg-gray-100 px-4 py-8 print:bg-white print:p-0">
        <div className="mx-auto max-w-[297mm] bg-white p-8 font-sans text-[11px] text-gray-900 shadow-md print:max-w-none print:p-0 print:shadow-none">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {logoUrl && <img src={logoUrl} alt="Logo" className="h-12 w-auto object-contain" />}
              {settings?.denominazione && (
                <div>
                  <p className="text-[14px] font-bold">{settings.denominazione}</p>
                  <p className="text-[10px] text-gray-500">{[settings.indirizzo, settings.piva ? `P.IVA ${settings.piva}` : null].filter(Boolean).join(' — ')}</p>
                </div>
              )}
            </div>
            <div className="text-right">
              <p className="text-[15px] font-bold">Estratto scadenze</p>
              <p className="text-[10px] text-gray-500">{descrizioneFiltri}</p>
            </div>
          </div>

          {righe.length === 0 ? (
            <p className="py-10 text-center text-gray-500">Nessuna scadenza con questi filtri.</p>
          ) : (
            <table className="w-full border-collapse">
              <thead className="table-header-group">
                <tr className="border-b-2 border-gray-300 text-left text-[9px] uppercase tracking-wider text-gray-500">
                  <th className="py-1.5 pr-2">Data</th>
                  <th className="py-1.5 pr-2">Fornitore e descrizione</th>
                  <th className="py-1.5 pr-2">Tipologia</th>
                  <th className="py-1.5 pr-2">Conto</th>
                  <th className="py-1.5 pr-2 text-right">Importo</th>
                  <th className="py-1.5 pr-2">Stato</th>
                  <th className="py-1.5 pr-2">Fatture collegate</th>
                  <th className="py-1.5">Allegato</th>
                </tr>
              </thead>
              <tbody>
                {righe.map(r => {
                  // Miniatura dal server (la foto originale puo' pesare MB); il clic apre l'allegato intero
                  const url = r.allegato ? allegati[r.allegato] : undefined
                  const mini = r.allegato ? `/api/scadenze/miniatura?p=${encodeURIComponent(r.allegato)}` : undefined
                  return (
                    <tr key={r.id} className="break-inside-avoid border-b border-gray-200 align-top">
                      <td className="whitespace-nowrap py-1.5 pr-2">{r.data ? dataIt(r.data) : 'Da programmare'}</td>
                      <td className="py-1.5 pr-2">
                        <p className="font-semibold">{r.fornitore || '—'}</p>
                        {r.descrizione && <p className="whitespace-pre-line text-gray-600">{r.descrizione}</p>}
                        {r.rata && <p className="text-gray-500">{r.rata}</p>}
                      </td>
                      <td className="py-1.5 pr-2">{ETICHETTA_CATEGORIA[r.categoria]}</td>
                      <td className="py-1.5 pr-2">{r.conto ?? ''}</td>
                      <td className={`whitespace-nowrap py-1.5 pr-2 text-right font-semibold ${r.stato === 'annullata' ? 'text-gray-400 line-through' : ''}`}>{euro(r.importo)}</td>
                      <td className={`whitespace-nowrap py-1.5 pr-2 font-semibold ${COLORE_STATO[r.stato]}`}>{ETICHETTA_STATO_RIGA[r.stato]}</td>
                      <td className="py-1.5 pr-2 text-[10px]">
                        {r.fatture.map((f, i) => <p key={i}>{testoFattura(f)}</p>)}
                      </td>
                      <td className="py-1.5">
                        {mini && (
                          <a href={url} target="_blank" rel="noreferrer">
                            <img src={mini} alt="Allegato" loading="eager" className="h-[25mm] max-w-[35mm] rounded border border-gray-200 object-contain"
                              onError={e => { e.currentTarget.style.display = 'none' }} />
                          </a>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {righe.length > 0 && (
            <table className="mt-4 ml-auto break-inside-avoid border-collapse text-[11px]">
              <thead>
                <tr className="border-b-2 border-gray-300 text-left text-[9px] uppercase tracking-wider text-gray-500">
                  <th className="py-1 pr-6">Totali</th><th className="py-1 pr-6 text-right">N.</th>
                  <th className="py-1 pr-6 text-right">Pagato</th><th className="py-1 pr-6 text-right">Da pagare</th><th className="py-1 text-right">Totale</th>
                </tr>
              </thead>
              <tbody>
                {totali.perCategoria.map(t => (
                  <tr key={t.categoria} className="border-b border-gray-200">
                    <td className="py-1 pr-6">{ETICHETTA_CATEGORIA[t.categoria]}</td><td className="py-1 pr-6 text-right">{t.n}</td>
                    <td className="py-1 pr-6 text-right">{euro(t.pagato)}</td><td className="py-1 pr-6 text-right">{euro(t.daPagare)}</td>
                    <td className="py-1 text-right">{euro(t.totale)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="py-1 pr-6">Totale</td><td className="py-1 pr-6 text-right">{totali.perCategoria.reduce((a, t) => a + t.n, 0)}</td>
                  <td className="py-1 pr-6 text-right">{euro(totali.pagato)}</td><td className="py-1 pr-6 text-right">{euro(totali.daPagare)}</td>
                  <td className="py-1 text-right">{euro(totali.totale)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>

      <style>{`
        @page { size: A4 landscape; margin: 10mm 12mm; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
      `}</style>
    </>
  )
}
