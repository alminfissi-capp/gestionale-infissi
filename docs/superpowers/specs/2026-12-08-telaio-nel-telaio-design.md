# Telaio dentro un telaio (voce disegnata) — design

Data: 2026-12-08. Approvato dall'utente in conversazione.

## Perché
Caso reale: veranda con struttura (telaio, montanti, traversi) e vetri fissi con fermavetro; in un
campo, al posto di vetro+fermavetro, va un **telaio scorrevole** con dentro **due ante scorrevoli**.
Oggi una zona può essere vuota, riempita, divisa o anta: manca il telaio intermedio.

## Obiettivi
- Nuovo contenuto di zona `telaio`: occupa tutto il campo e ne segue la forma (anche inclinata).
  Dentro ha una zona normale (dividere, ante, riempire come sempre).
- Mettendo il telaio su una zona che ha già un contenuto, quel contenuto passa **dentro** il telaio.
- "Elimina telaio" riporta la zona com'era, tenendo il contenuto interno.
- I lati del telaio interno sono pezzi con ruolo `telaio`, assegnabili in ufficio (filtro telaio,
  serie accese), nomi "Telaio 2 sinistro/alto/destro/basso" (numerati se più di uno: Telaio 2, 3…).
- Dettagli costruttivi / stampa: riga **TELAIO 2** (3…) sotto TELAIO, stesso formato (un codice se
  i lati sono uguali, altrimenti per lato).
- Pulsante "Telaio" nel pannello della zona, grande da toccare (tablet).

## Non obiettivi
- Telaio rientrato con misure proprie o spazio intorno: il telaio riempie sempre il campo.
- Calcolo prezzi/tagli veri: la voce disegnata resta fuori dal calcolo.

## Anti-obiettivi
- Voci già salvate che cambiano aspetto o perdono assegnazioni: il formato si estende soltanto.

## Approcci
- **Scelto: nuovo tipo di contenuto `{ tipo: 'telaio'; id; interno: Zona }`** nell'albero zone.
  Generale (anche battente dentro veranda), stesso meccanismo di ante/divisioni.
- Scartato: opzione "con telaio" sull'anta scorrevole — copre un caso solo.

## Design
- `types/rilievo-grafico.ts`: `Contenuto` += `{ tipo: 'telaio'; id: string; interno: Zona }`.
- `lib/rilievo-grafico/geometria.ts` (`calcolaDisegno.visita`): per il telaio, un pezzo per tag
  di bordo del poligono della zona (`trattiPerTag`), id `${c.id}:${tag}`, ruolo `telaio`,
  `elemento: c.id`, larghezza `(copertura + SPESSORE.telaio) * 2`; zona interna con coperture
  aumentate di `SPESSORE.telaio` (come per le ante) e `visita(c.interno, …, prof + 1)`.
  Id stabili dall'albero → le assegnazioni sopravvivono ai cambi di misura.
- `lib/rilievo-grafico/modifiche.ts`: `mettiTelaio(radice, zonaId)` (contenuto attuale → interno),
  `togliTelaio(radice, telaioId)` (interno → zona). `eliminaElemento` gestisce anche il telaio.
- `PannelloStruttura`: pulsante "Telaio" per la zona; selezionando un lato del telaio interno,
  pannello con "Elimina telaio".
- `ruoli.ts` / potatura assegnazioni: i nuovi pezzi sono `telaio`, nessun ruolo nuovo.
- Dettagli costruttivi (`dettagliVoceDisegnata`): pezzi telaio raggruppati per `elemento`
  (`telaio` esterno = TELAIO, gli altri = TELAIO 2, 3… in ordine di visita).
- Test puri: geometria (4 pezzi telaio interno su campo rettangolare, zona interna più piccola,
  id stabili cambiando misura), modifiche (metti/togli conserva il contenuto), dettagli (riga TELAIO 2).

## Lasciato a chi costruisce
Nomi esatti dei pezzi quando i telai interni sono più d'uno; icona del pulsante.
