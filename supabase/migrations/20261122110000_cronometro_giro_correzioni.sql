-- Correzioni al giro del cronometro (revisione finale del 2026-11-22).
-- 1. Il riavvio vale solo per OGGI: un evento passato col flag non deve mai
--    partire con un'apertura gia' trascorsa, altrimenti il giro dopo lo chiude
--    con 9 ore mai lavorate e la catena si ripercorre a cascata.
-- 2. Il giorno da riavviare si conta da quello lavorato davvero (il giorno di
--    avviato_at), non dalla data dell'evento: un lunedi' avviato giovedi'
--    deve passare il testimone a venerdi', non a martedi'.
-- 3. La partenza ricontrolla stato e flag sulla riga che aggiorna: un tasto
--    premuto mentre il giro gira non viene sovrascritto.
-- 4. Spostare un evento su un altro giorno toglie il riavvio automatico.

CREATE OR REPLACE FUNCTION cronometro_giro()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r       record;
  v_fine  timestamptz;
  v_oggi  date := (now() AT TIME ZONE 'Europe/Rome')::date;
BEGIN
  FOR r IN
    SELECT e.id, e.organization_id, e.avviato_at, e.catena_id, e.data
    FROM eventi_calendario e
    WHERE e.stato = 'in_corso' AND e.avviato_at IS NOT NULL
    FOR UPDATE SKIP LOCKED
  LOOP
    v_fine := fine_giornata_lavorativa(r.organization_id, r.avviato_at);
    CONTINUE WHEN now() < v_fine;

    IF v_fine = r.avviato_at THEN
      -- Partita dopo la chiusura o in un giorno chiuso: non e' una giornata
      -- lavorata, torna da programmare e non riavvia niente.
      UPDATE eventi_calendario
      SET stato = 'programmato', avviato_at = NULL, avvio_automatico = false, updated_at = now()
      WHERE id = r.id;
    ELSE
      UPDATE eventi_calendario
      SET secondi_lavorati = secondi_lavorati + secondi_lavorativi(r.organization_id, r.avviato_at, v_fine),
          avviato_at = NULL,
          stato = 'completato',
          avvio_automatico = false,
          updated_at = now()
      WHERE id = r.id;

      IF r.catena_id IS NOT NULL THEN
        UPDATE eventi_calendario
        SET avvio_automatico = true, updated_at = now()
        WHERE id = (
          SELECT n.id FROM eventi_calendario n
          WHERE n.organization_id = r.organization_id
            AND n.catena_id = r.catena_id
            AND n.data > GREATEST(r.data, (r.avviato_at AT TIME ZONE 'Europe/Rome')::date)
            AND n.stato = 'programmato'
          ORDER BY n.data, n.ora_inizio
          LIMIT 1
        );
      END IF;
    END IF;
  END LOOP;

  -- Un flag rimasto su un giorno gia' passato non vale piu'.
  UPDATE eventi_calendario
  SET avvio_automatico = false, updated_at = now()
  WHERE avvio_automatico AND data < v_oggi;

  -- Avvio all'apertura esatta di oggi, non all'ora del giro. Un giorno chiuso
  -- non ha finestre: l'evento aspetta di essere spostato.
  UPDATE eventi_calendario e
  SET stato = 'in_corso', avviato_at = a.apertura, avvio_automatico = false, updated_at = now()
  FROM (
    SELECT x.id, min(f.inizio) AS apertura
    FROM eventi_calendario x, LATERAL finestre_giorno(x.organization_id, x.data) f
    WHERE x.avvio_automatico
      AND x.stato = 'programmato'
      AND x.data = v_oggi
    GROUP BY x.id
  ) a
  WHERE e.id = a.id
    AND a.apertura <= now()
    AND e.avvio_automatico
    AND e.stato = 'programmato';
END;
$$;

REVOKE ALL ON FUNCTION cronometro_giro() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION eventi_calendario_togli_avvio_se_spostato()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.data IS DISTINCT FROM OLD.data THEN
    NEW.avvio_automatico := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS eventi_calendario_togli_avvio_se_spostato ON eventi_calendario;
CREATE TRIGGER eventi_calendario_togli_avvio_se_spostato
  BEFORE UPDATE OF data ON eventi_calendario
  FOR EACH ROW EXECUTE FUNCTION eventi_calendario_togli_avvio_se_spostato();
