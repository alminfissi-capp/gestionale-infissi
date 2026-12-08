# Barra comandi del disegno come FP PRO — design

Data: 2026-12-08. Approvato dall'utente in conversazione. Prima parte: solo i comandi che
WinStudio ha già; i nuovi (Aria, Fascia, Zoccolo, Cambio mano, Copia/Incolla) dopo, uno alla volta.

## Perché
I comandi del disegno sono sparsi (riga sopra il disegno, pannello che compare solo dopo aver
toccato una zona). L'utente lavora in FP PRO e vuole le opzioni tutte visibili, "proprio come
FP PRO": barra a gruppi con nome sotto, **prima il comando poi tocco la zona**.

## Obiettivi
- Barra a gruppi (scheda Struttura) con icona + scritta e nome del gruppo sotto:
  Struttura (Forme, Seleziona) · Modifica (Annulla, Ripeti, Cancella) · Macro (Telaio,
  Ovaline/Doghe, Lamelle) · Elementi (Montante, Traverso, Griglia ▾, Traccia) · Ante
  (Battente ▾ sx/dx, Anta-ribalta ▾ sx/dx, Ribalta, Scorrevole ▾ 2/3/4) · Riempimento
  (Vetro, Pannello, Vuota) · Gestione (Pannello laterale).
- Un comando acceso resta acceso: ogni zona/pezzo toccato lo riceve. Si spegne toccandolo di
  nuovo o con Seleziona (quello di partenza). Sopra il disegno: nome del comando attivo e cosa fare.
- Seleziona = comportamento di oggi: tocco = selezione, il pannello a destra mostra i dettagli.
- Tablet: pulsanti ≥ 44px; la barra scorre in orizzontale se non entra.

## Regole dei comandi (pure, `lib/rilievo-grafico/comandi.ts`)
Bersaglio = zona finale toccata, o pezzo toccato. Un fermavetro/fermapannello vale come la sua zona.
- Montante / Traverso: zona → divisa a metà (la misura si cambia toccando la quota, come oggi).
- Griglia: zona → colonne × righe con i passanti scelti nella tendina.
- Anta (apertura, numero, mano dalla tendina): zona → ante; pezzo di un'anta → aggiorna quell'anta.
- Telaio: zona → telaio interno; pezzo di un'anta → telaio intorno all'anta.
- Vetro/Pannello/Doghe/Lamelle/Vuota: zona → riempimento.
- Cancella: montante/traverso → toglie quel taglio; anta/riporto → toglie l'anta; telaio interno →
  toglie il telaio; zona → vuota. Telaio esterno: non si cancella (avviso).
- Bersaglio non adatto (es. Montante su un pezzo di telaio): niente cambia, avviso breve.

## Non obiettivi
Comandi nuovi di FP PRO; icone originali di FP PRO (non disponibili come file: icone lucide
simili, scelta di Claude); schede Profili e Colori invariate.

## Scelte di Claude
- Serie resta nella riga delle schede (serve anche in Profili e Colori), non nella barra.
- Icone lucide al posto di quelle di FP PRO.
- Traccia resta un modo a sé (riga tracciata col dito) dentro Elementi.
