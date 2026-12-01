# Anticipo fattura dalla distinta PDF — design breve

## Perché
Inserire un anticipo fattura oggi vuol dire ricopiare a mano dalla distinta della banca
linea, riferimento, importo, date e commesse. Lo si vuole fare caricando il PDF della
distinta, con i numeri esatti della banca, e tenere il PDF come allegato dell'anticipo.

## Obiettivi
- Nel dialog "Anticipo" un pulsante **"Carica distinta PDF"** che legge il file e riempie:
  linea, riferimento, importo, erogato il, scadenza, commesse (quando si trovano).
- Il PDF resta allegato all'anticipo e si riapre dal dialog ("Vedi distinta").
- Si può allegare o sostituire la distinta anche su un anticipo già esistente.
- **La distinta è sempre visibile e stampabile, anche ad anticipo rimborsato (archiviato).**
  Ogni riga del blocco fidi che ha una distinta, aperta o fra i "Rimborsati", mostra
  un'icona documento che la apre direttamente, senza passare dal dialog di modifica (le
  righe rimborsate oggi non hanno il tasto Modifica). Si apre nel visualizzatore dentro
  l'app, con un pulsante **Stampa** e uno **Scarica**.
- Spuntare "rimborsato" non tocca mai il file. Il file si cancella solo eliminando
  l'anticipo (mia scelta: senza anticipo resterebbe un file orfano, che nessuno può aprire).

## Non obiettivi
- Nessun salvataggio automatico: i campi si riempiono, la persona controlla e preme Salva.
- Nessun calcolo dell'80%: i numeri vengono dalla distinta, non si ricavano.
- Solo il formato Sicilbanca "Portafoglio effetti – Fatture SBF da clienti" (l'unica linea
  esistente). Un PDF diverso dà un messaggio chiaro e non riempie niente.

## Approcci
1. **PDF della distinta letto in WinStudio** — scelto: numeri esatti della banca, PDF archiviato.
2. Fattura scelta da Fatture in Cloud con 80% calcolato — scartato: numeri calcolati, non
   quelli della banca, e la data di erogazione resta a mano.

## Come
- **Lettura nel browser** con il lettore PDF gia' in uso (`lib/pdfText.ts`); il testo va a
  una funzione pura `lib/distinta-anticipo.ts` (con test Vitest sul testo della distinta del
  28/10/2026) che estrae: per ogni fattura numero, data, cliente, importo anticipato,
  importo fattura, scadenza; data operazione; numero del conto addebitato ("030 ANTICIPO
  S.B.F. … D").
- **Riferimento** nel formato gia' usato: `Fatt. 110/2026 del 27/10/2026`.
- **Linea**: quella il cui nome contiene le ultime 4 cifre del conto addebitato (…1388 →
  "SICILBANCA (1388)"); se nessuna corrisponde resta la scelta attuale.
- **Commesse**: dalla fattura in `fatture_emesse` (numero + anno) → `commesse_fatture`.
  Se non ci sono legami il campo resta vuoto e si sceglie a mano come oggi.
- **Allegato**: il PDF si carica dal browser su Supabase Storage (bucket privato
  `commesse-docs`, percorso `anticipi/{anticipoId}/distinta.pdf`); nuova colonna
  `anticipi_fattura.distinta_path`. Apertura con URL firmato.
- **Mia scelta — distinta con piu' fatture**: la banca le anticipa e le fa rientrare una
  per una, quindi resta un anticipo per fattura (come i dati attuali). Il dialog mostra le
  fatture lette e si sceglie quale inserire; la stessa distinta si allega a ciascuno.
- **Mia scelta — doppioni**: se esiste gia' un anticipo con lo stesso riferimento, avviso
  ("Questa fattura risulta gia' anticipata") ma senza bloccare.

- **Stampa**: il PDF si scarica come blob e si mostra da un indirizzo locale, cosi' il
  pulsante Stampa puo' stampare l'iframe; dove il browser non lo permette (telefono) il
  pulsante apre il PDF in una nuova scheda, da cui si stampa.

- **Proroghe** (richiesto dall'utente): a volte si chiede alla banca una proroga e la
  scadenza si cambia a mano nel dialog, come gia' oggi. Resta cosi'. Per non annullare una
  proroga, **su un anticipo gia' salvato la distinta si allega soltanto**: nessun campo viene
  riscritto. I campi si riempiono dalla distinta solo su un anticipo nuovo.

## Lasciato a chi costruisce
Dettagli di layout del pulsante e dei messaggi nel dialog, nomi interni delle funzioni.
