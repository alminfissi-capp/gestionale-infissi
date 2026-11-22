# Cronometro delle attività dentro gli orari di lavoro — design breve

## Perché
Il cronometro conta da play a stop, notte compresa: ci sono giornate da 248 ore
(45-2026, 12/10). Con ore così non si può fare contabilità di commessa, né in
futuro un'ottimizzazione del calendario con l'IA. Serve che conti solo le ore
vere di lavoro.

## Cosa deve fare (deciso dall'utente)
- Conta solo dentro gli orari di lavoro: 8–13 e 14–18 (sabato 8–13), giorni di
  chiusura esclusi.
- Alle 18 (chiusura del giorno) l'attività in corso si chiude da sola e diventa
  **completata**.
- Se l'attività fa parte di una catena (lavorazione/posa su più giorni) e alle
  18 stava correndo, l'attività del giorno lavorativo successivo della stessa
  catena **parte da sola all'apertura** (8:00), con le stesse regole.
- Se prima delle 18 qualcuno aveva premuto stop o blocco, il giorno dopo non
  riparte niente.

## Non obiettivi
- Non si correggono le ore storiche già registrate (si valuta a parte).
- Niente ottimizzazione/IA del calendario: progetto successivo.
- Niente avvisi al cliente: restano a comando.

## Approcci considerati
1. **Conteggio "a finestre" in Postgres + giro automatico ogni 5 minuti** (scelto).
   Il tempo si calcola sempre come intersezione fra la sessione e le finestre di
   lavoro: anche se il giro arriva in ritardo, le ore restano giuste. Il giro fa
   solo le transizioni (chiusura alle 18, avvio alle 8).
2. Giro automatico alle 13, 14, 18 e 8 che spegne/accende il cronometro: più
   semplice, ma un giro in ritardo o saltato scrive minuti sbagliati, e gli orari
   cambiano per giorno e per organizzazione.
3. Calcolo solo dal browser: scartato, contraddice la regola "il cronometro lo
   muove Postgres" (tablet con orologi sfasati).

## Come (scelte mie, correggibili)
- **Pausa pranzo negli orari di lavoro**: `OrarioGiorno` prende `pausa_inizio` /
  `pausa_fine` (facoltativi, null = nessuna pausa). Default 13:00–14:00 nei
  giorni feriali; si modifica in Impostazioni → Orari di lavoro.
- **Funzione SQL `secondi_lavorativi(org, da, a)`**: somma i secondi di `[da, a]`
  che cadono nelle finestre di lavoro di ogni giorno, in ora `Europe/Rome`,
  saltando i giorni chiusi (orario settimanale + chiusure, anche ricorrenti).
  `set_stato_attivita` la usa al posto di `now() - avviato_at`.
- **Una sessione non scavalca la giornata**: quando si chiude, conta al massimo
  fino alla chiusura del giorno in cui è partita.
- **Colonna `avvio_automatico boolean`** sull'evento: la mette il giro sul giorno
  dopo della catena; il giro all'apertura di quel giorno avvia l'evento con
  `avviato_at` = ora di apertura esatta. Un cambio di stato manuale la azzera.
- **Giro `cronometro_giro()`** con pg_cron ogni 5 minuti, dentro Postgres (niente
  chiamata HTTP).
- **Browser**: il cronometro a schermo usa la stessa regola (funzione pura in
  `lib/`, con test) per fermarsi in pausa e alle 18 senza aspettare il giro.

## Lasciato a chi costruisce
Nomi esatti, struttura dei test, come passare orari e chiusure al riquadro
Attività.
