// L'ultima modifica non ancora salvata dell'editor inox: la prende una sola volta chi arriva prima
// (il timer degli 800 ms, l'uscita dall'editor o la chiusura della pagina). Puro.
export function creaCodaSalvataggio<T>(salva: (dati: T) => Promise<boolean>) {
  let attesa: { dati: T } | null = null
  return {
    metti(dati: T) { attesa = { dati } },
    inAttesa() { return attesa !== null },
    /** Salva subito l'ultima modifica in attesa; true se non c'era niente o e' andata bene */
    async svuota(): Promise<boolean> {
      if (!attesa) return true
      const { dati } = attesa
      attesa = null
      return salva(dati)
    },
  }
}
