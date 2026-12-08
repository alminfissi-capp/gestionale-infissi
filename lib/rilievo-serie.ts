import type { ElencoSerieAccessori, GruppoAccessori, NomiSerie, SerieVisibile } from '@/types/rilievo-serie'

const perOrdine = <T extends { ordine: number }>(a: T, b: T) => a.ordine - b.ordine

/** Serie attive in ordine, poi quelle della voce non piu' attive (spegnibili, non spariscono). */
function ordineSerie(elenco: ElencoSerieAccessori, altre: number[]): { fpId: number; attiva: boolean }[] {
  const attive = [...elenco.serie].sort(perOrdine).map(s => s.serieFpId)
  const insieme = new Set(attive)
  return [
    ...attive.map(fpId => ({ fpId, attiva: true })),
    ...[...new Set(altre)].filter(id => !insieme.has(id)).map(fpId => ({ fpId, attiva: false })),
  ]
}

/** Le caselle della scelta serie nella voce disegnata. */
export function serieDaMostrare(elenco: ElencoSerieAccessori, serieVoce: number[], nomi: NomiSerie): SerieVisibile[] {
  return ordineSerie(elenco, serieVoce).map(({ fpId, attiva }) => ({
    fpId, attiva, nome: nomi.get(fpId)?.nome ?? `Serie ${fpId}`, descrizione: nomi.get(fpId)?.descrizione ?? null,
  }))
}

/**
 * Accessori delle cartelle delle serie accese, serie > cartella > voci. Con un testo restano
 * solo le voci che lo contengono (codice o descrizione) e le cartelle con almeno una voce.
 */
export function accessoriPerSerie(elenco: ElencoSerieAccessori, serieAccese: number[], testo: string, nomi: NomiSerie): GruppoAccessori[] {
  const accese = new Set(serieAccese)
  const q = testo.trim().toLowerCase()
  const trova = (s: string | null) => (s ?? '').toLowerCase().includes(q)
  return ordineSerie(elenco, serieAccese)
    .filter(s => accese.has(s.fpId))
    .map(({ fpId }) => ({
      serieFpId: fpId,
      nomeSerie: nomi.get(fpId)?.nome ?? `Serie ${fpId}`,
      cartelle: elenco.cartelle.filter(c => c.serieFpId === fpId).sort(perOrdine)
        .map(c => ({ id: c.id, nome: c.nome, voci: [...c.voci].sort(perOrdine).filter(v => !q || trova(v.codice) || trova(v.descrizione)) }))
        .filter(c => !q || c.voci.length > 0),
    }))
    .filter(g => g.cartelle.length > 0)
}
