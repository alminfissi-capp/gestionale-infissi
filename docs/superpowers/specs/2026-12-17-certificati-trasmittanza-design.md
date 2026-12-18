# Certificati di trasmittanza termica dal rilievo — design

Data: 2026-12-17 · Stato: approvato dall'utente il 2026-12-17 (banco di prova: l'utente fa 5–10 calcoli in FP PRO e avvisa)

## Perché

Oggi l'utente fa i certificati di trasmittanza (Uw) con FP PRO: ricostruisce i serramenti, scrive a mano l'Ug,
manda in calcolo e stampa. È lento. Vuole farli da WinStudio partendo dai serramenti già configurati nel rilievo.

I certificati vanno **al cliente e ai suoi tecnici per la comunicazione ENEA**: devono essere corretti, precisi e
difendibili. Un numero sbagliato o non giustificabile è peggio di nessun certificato.

## Obiettivi

- Dal rilievo scegliere le voci FP e ottenere per ognuna l'Uw calcolato **come FP PRO**, secondo la
  UNI EN ISO 10077-1, sulle misure reali della voce.
- Un PDF A4 per il cliente/tecnico con tutti i passaggi (aree, Ug, Uf, Psi, perimetri, risultato) e il confronto
  con il limite della zona climatica.
- Nessun certificato se manca un dato vero: avviso chiaro su cosa manca.

## Non obiettivi

- Avvolgibili, persiane, cassonetti (Uws, ΔR, media giorno/notte): l'utente non li mette mai nel certificato.
- Facciate continue (variante "Facciate" di FP PRO).
- Voci disegnate (rilievo grafico) e vetrine inox: solo voci FP nella prima versione.
- Dichiarazione di prestazione CE (DoP): fuori da questo lavoro.
- Fattore solare g / schermature.

## Anti-obiettivi (fallimento anche se "funziona")

- Uw diverso da quello che FP PRO darebbe sugli stessi dati.
- Uw calcolato con le larghezze stimate (`LARGHEZZE_PREDEFINITE`: telaio 50, anta 55, incastro 12,5) invece che
  con le sezioni vere.
- Psi a zero o omesso (FP lo permette: il calcolo Edilsider salvato ha Psi 0 → Uw sottostimato).
- Valori segnaposto di FP (Uf = 7 nelle serie senza dati) finiti in un certificato.
- Limiti di zona del 2011 (tabella `trasmtermica_zone` di FP) presentati come requisiti attuali.

## Come calcola FP PRO (analisi del 2026-12-17, sola lettura)

Fonti: modello `C:\FP_PRO\Termotrasmittanza.ita`, query `C:\FP_PRO\Sql\TermoTrasm.xml`, tabelle MySQL
`fp_pro32_edilsider`.

```
Uw = (Ag·Ug + Ap·Up + Af·Uf + Lg·Psi_g + Lp·Psi_p) / (Ag + Ap + Af)
```

- **Uf** per *incrocio di profili* (sezione), non per profilo: tabella `termotrasmprofcomb` (2.675 righe su
  edilsider): `Serie01..10 / Codice01..10`, `TrasmittanzaTermica`, `BinarioScorrevole` (scorrevoli), `Variante`,
  `m_formula/q_formula` (tutte a 0 sui dati attuali). La query `GET_TTPROFILI` cerca la combinazione nell'ordine
  dato **o** in quello inverso, con lo stesso `BinarioScorrevole`; `GET_TTPROFILI_DEFAULT` = riga della serie con
  codici vuoti (Uf di serie). Posizioni delle sezioni in `termotrasmposizionesezione` (T, TA, AA, AM, AMA, TAZ,
  T1/T2/T3 scorrevoli...).
- **Uf medio** della voce (`trasmtermicaprofilimedia`) = media degli Uf delle sezioni; la pesatura esatta va
  ricavata (vedi Verifica).
- **Ug/Up**: dal catalogo vetri/pannelli, ma su edilsider l'Ug c'è in 1 vetro su 202 → nella pratica scritto a
  mano (`trasmtermicavetricustom`).
- **Psi vetro**: `trasmlinearevetri` per `idmateriale` (da `serie_profili.idmateriale`, 2 = alluminio TT) ×
  `bassoemissivo` × `intercalare` (canalina calda). Alluminio TT: 0,08 / 0,11 (b.e.) / 0,06 (calda) / 0,08 (b.e.+calda).
- **Calcoli salvati**: `stato_commesse_termotrasmittanza` (aree, perimetri, medie, numeratore, denominatore, Uw)
  e `stato_commesse_termtrasmprofcomb` (**gli incroci usati, con il loro Uf**), per etichetta di voce.

Verificato su due calcoli salvati: edilsider (2,650×1,1 + 1,120×1,6)/3,77 = 1,25; varie
(1,142×0,7 + 0,678×2,99 + 6,628×0,035)/1,82 = 1,68.

## Approcci considerati

| | Approccio | Pro | Contro |
|---|---|---|---|
| **A (scelto)** | Aree dalle sezioni vere dei profili (DXF) e dagli accostamenti di FP, come FP PRO | È la regola di FP; vale per tutte le serie; migliora anche i prezzi | Il più lungo; sovrapposizione anta/telaio in parte nel .NOD non decifrato |
| B | Larghezze fisse già presenti nel motore | Pochi giorni | Numeri approssimati: inaccettabile per l'ENEA |
| C | Tabella a mano delle quote in vista per serie | Esatta per le serie inserite | Tabella in più da mantenere, non è la regola di FP, può divergere |

Scelto dall'utente: **A**, "come FP".

## Decisioni dell'utente

1. Certificati per cliente e tecnici, per l'ENEA → precisione prima della velocità.
2. **Ug scritto a mano** (come fa oggi in FP), nessun catalogo vetri da mantenere.
3. Niente avvolgibili/cassonetti.
4. Aree dalle sezioni vere dei profili, come FP (approccio A).

## Proposte di Claude (da confermare leggendo)

1. **Ug una volta per rilievo**, valido per tutte le voci, sovrascrivibile sulla singola voce. Accanto: spunte
   *basso emissivo* e *canalina calda* (stessa granularità). Il Psi esce dalla tabella di FP, mai a mano, mai 0.
2. **Uf di serie (riga di default di FP)**: si usa come fa FP quando l'incrocio non c'è, ma il certificato lo dice
   ("Uf di serie") e l'avviso lo mostra prima della stampa. Uf = 7 o ≤ 0 → blocco.
3. **Zona climatica** dal comune del cantiere/cliente, con la tabella comuni→zona di FP (`trasmtermica_comuni`),
   modificabile a mano. **Limiti ENEA** dal DM 6/8/2020 (all. E): A e B 2,60 · C 1,75 · D 1,67 · E 1,30 · F 1,00
   W/m²K — **da verificare sul testo del decreto prima di scriverli**; la tabella dei limiti FP del 2011 non si usa.
4. **Fotografia**: alla stampa si salvano i valori usati (aree, incroci e Uf, Ug, Psi, zona, versione dei dati
   sincronizzati). Un certificato ristampato è identico; se ricalcolando oggi esce diverso, avviso.
5. **Documento**: un PDF per rilievo. Pagina 1 riepilogo (cliente "Nome Cognome", cantiere, zona, tabella voci:
   n., tipologia, serie, L×H, area, Uw, limite, esito). Poi una pagina per voce come quella di FP: formula,
   ogni grandezza col suo valore, elenco degli incroci con Uf, Ug "dichiarato dal fornitore della vetrocamera",
   nota della norma, spazio timbro e firma. Dati azienda da Impostazioni.
6. **Arrotondamenti come FP**: aree in m² a 6 decimali nel calcolo, Uw a 2 decimali.

## Come si costruisce

### Dati (ponte, sola lettura — `ponte/src/mysql-sola-lettura.ts`, mai scritture in FP PRO)
Nuove tabelle Supabase sincronizzate dal ponte, stesso schema delle altre `fp_*` (organization_id, fp_id,
presente, segno_server, RLS select per organizzazione):
- `fp_trasmittanze_incroci` ← `termotrasmprofcomb`
- `fp_psi_vetri` ← `trasmlinearevetri`
- materiale della serie ← `serie_profili.idmateriale` (colonna su `fp_serie` o tabella a parte)
- `fp_comuni_zone` ← `trasmtermica_comuni` (comune, provincia, zona, gradi giorno)

### Calcolo (logica pura, testata, in `lib/fppro/trasmittanza/`)
1. Geometria della voce con `pezziECampi` **solo con sezioni vere**: se un profilo della voce non ha
   `fp_profili_sezioni.vista` → blocco (niente ripiego su `LARGHEZZE_PREDEFINITE`), con il codice mancante.
   Accostamenti FP (`fp_accostamenti`) usati come nel motore prezzi.
2. **Ag, Lg** = zone visibili dei riempimenti vetro (`campi[].zona`, non le misure di taglio del vetro);
   **Ap, Lp** per i pannelli; **Af** = L×H − Ag − Ap.
3. **Sezioni**: per ogni lato di ogni zona, l'elenco dei profili attraversati (telaio, anta, montante, riporto...)
   secondo la regola di FP; ricerca dell'incrocio in avanti e al contrario + binario scorrevole; poi default di serie.
4. **Uf medio** pesato come FP; Uw con la formula sopra.
5. Esito per voce: `{ ok, Uw, grandezze, incroci[], avvisi[] }` oppure `{ bloccato, motivi[] }`.

### Interfaccia
- Nel rilievo (ufficio): pulsante "Trasmittanze" → elenco voci FP con Uw o motivo del blocco; campi Ug,
  basso emissivo, canalina calda (rilievo, e override per voce); comune/zona.
- "Stampa certificati" → route `(print)` A4 (come le altre stampe), salvataggio della fotografia.
- Voci disegnate/inox mostrate come "non comprese".

## Verifica (vincolante prima di attivare la stampa)

- **Banco di prova**: l'utente fa 5–10 certificati in FP PRO su voci diverse (battente 1 e 2 ante, fisso, con
  traverso/montante, scorrevole alzante e non, almeno 3 serie). FP li salva in `stato_commesse_termotrasmittanza`
  e `stato_commesse_termtrasmprofcomb`: lo strumento del banco (come `ponte/strumenti/banco-prova.ts`) confronta
  **incroci usati** (stessi codici), **Ag, Af, Lg** (tolleranza da fissare, es. ±0,5%), **Uf medio** e **Uw**
  (uguale al centesimo).
- Pesatura dell'Uf medio: ricavarla dai calcoli con Uf diversi tra le sezioni (es. varie, AL_SL65: 3,52 / 3,48 /
  3,57 → 3,51), poi confermarla sul banco.
- Regola di FP (`feedback_copiare_regole_fppro`): ogni differenza si risolve trovando dove FP scrive la regola,
  non tarando costanti. Ciò che resta dedotto va dichiarato.
- Finché il banco non torna, la stampa resta spenta (la schermata può mostrare i valori come "in verifica").

## Lasciato al costruttore

- Regola esatta di FP per individuare i profili di una sezione (dalle posizioni T/TA/AA/AM... e dai calcoli salvati).
- Sovrapposizione anta/telaio quando mancano gli accostamenti di FP (.NOD): se non si ricava, voce bloccata, non stimata.
- Forma delle tabelle e dei componenti, nel solco di quelle esistenti.
