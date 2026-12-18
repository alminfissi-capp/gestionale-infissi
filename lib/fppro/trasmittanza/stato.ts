/**
 * Stampa dei certificati di trasmittanza. Accesa il 2026-12-18 su richiesta dell'utente, dopo il banco
 * di prova 105-2024 (8 voci su 8 identiche a FP PRO al centesimo). Le tipologie non ancora verificate
 * (scorrevoli, bilico, pannelli, montante contro traverso, coppie NOD assenti o ambigue) bloccano la
 * voce con il motivo, e una voce bloccata blocca la stampa del rilievo (motiviStampa in voce.ts).
 */
export const STAMPA_CERTIFICATI_ATTIVA = true
