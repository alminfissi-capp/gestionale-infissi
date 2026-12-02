// Tipo di attivita' proposto per l'arrivo di un ordine in calendario.
// La categoria impostata sul fornitore (anagrafica) sceglie la ricezione:
// alluminio → ricez_alluminio ("Ricez. Barre"), vetri → ricez_vetri, accessori → ricez_accessori.
// E' solo la proposta: nell'ordine si puo' sempre cambiare a mano.

export type CategoriaCalendario = 'alluminio' | 'vetri' | 'accessori'

export function tipoArrivoPerFornitore(
  tipi: { chiave: string }[],
  categoria: CategoriaCalendario | null | undefined,
): string {
  if (categoria) {
    const proprio = tipi.find((t) => t.chiave === `ricez_${categoria}`)
    if (proprio) return proprio.chiave
  }
  return (tipi.find((t) => t.chiave.startsWith('ricez')) ?? tipi[0])?.chiave ?? ''
}
