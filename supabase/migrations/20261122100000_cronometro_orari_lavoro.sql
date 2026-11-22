-- Cronometro dentro gli orari di lavoro.
-- Il tempo di un'attivita' si conta solo nelle finestre di lavoro del giorno
-- (apertura-pausa, pausa-chiusura), in ora italiana, saltando i giorni chiusi.
-- Un giro ogni 5 minuti chiude le attivita' alla chiusura e riavvia il giorno
-- dopo della stessa catena all'apertura. Spec:
-- docs/superpowers/specs/2026-11-22-cronometro-orari-lavoro-design.md

-- 1. Pausa pranzo negli orari: 13-14 sui giorni che la attraversano.
UPDATE settings s
SET orari_lavoro = (
  SELECT jsonb_agg(
    CASE
      WHEN (g->>'aperto')::boolean AND g->>'apertura' < '13:00' AND g->>'chiusura' > '14:00'
        THEN g || '{"pausa_inizio": "13:00", "pausa_fine": "14:00"}'::jsonb
      ELSE g || '{"pausa_inizio": null, "pausa_fine": null}'::jsonb
    END
    ORDER BY i
  )
  FROM jsonb_array_elements(s.orari_lavoro) WITH ORDINALITY AS a(g, i)
)
WHERE jsonb_typeof(s.orari_lavoro) = 'array';

ALTER TABLE settings ALTER COLUMN orari_lavoro SET DEFAULT '[
  {"aperto": true,  "apertura": "08:00", "chiusura": "19:00", "pausa_inizio": "13:00", "pausa_fine": "14:00"},
  {"aperto": true,  "apertura": "08:00", "chiusura": "19:00", "pausa_inizio": "13:00", "pausa_fine": "14:00"},
  {"aperto": true,  "apertura": "08:00", "chiusura": "19:00", "pausa_inizio": "13:00", "pausa_fine": "14:00"},
  {"aperto": true,  "apertura": "08:00", "chiusura": "19:00", "pausa_inizio": "13:00", "pausa_fine": "14:00"},
  {"aperto": true,  "apertura": "08:00", "chiusura": "19:00", "pausa_inizio": "13:00", "pausa_fine": "14:00"},
  {"aperto": true,  "apertura": "08:00", "chiusura": "12:30", "pausa_inizio": null,    "pausa_fine": null},
  {"aperto": false, "apertura": "08:00", "chiusura": "19:00", "pausa_inizio": null,    "pausa_fine": null}
]'::jsonb;

-- 2. Il giorno dopo della catena da avviare all'apertura.
ALTER TABLE eventi_calendario
  ADD COLUMN IF NOT EXISTS avvio_automatico boolean NOT NULL DEFAULT false;

-- 3. Le finestre di lavoro di un giorno: nessuna se chiuso, due con la pausa.
-- Stessa regola di finestreGiorno() in lib/cronometro.ts e di chiusuraCopre()
-- in lib/calendario.ts (ricorrenti per giorno-mese, anche a cavallo d'anno).
CREATE OR REPLACE FUNCTION finestre_giorno(p_org uuid, p_data date)
RETURNS TABLE (inizio timestamptz, fine timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_md text := to_char(p_data, 'MM-DD');
  v_g  jsonb;
  v_ap text;
  v_ch text;
  v_pi text;
  v_pf text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM chiusure c
    WHERE c.organization_id = p_org
      AND (
        (NOT c.ricorrente AND p_data BETWEEN c.data_inizio AND c.data_fine)
        OR (c.ricorrente AND CASE
              WHEN to_char(c.data_inizio, 'MM-DD') <= to_char(c.data_fine, 'MM-DD')
                THEN v_md BETWEEN to_char(c.data_inizio, 'MM-DD') AND to_char(c.data_fine, 'MM-DD')
              ELSE v_md >= to_char(c.data_inizio, 'MM-DD') OR v_md <= to_char(c.data_fine, 'MM-DD')
            END)
      )
  ) THEN
    RETURN;
  END IF;

  SELECT s.orari_lavoro -> (extract(isodow FROM p_data)::int - 1)
  INTO v_g
  FROM settings s
  WHERE s.organization_id = p_org;

  IF v_g IS NULL OR (v_g->>'aperto')::boolean IS NOT TRUE THEN
    RETURN;
  END IF;

  v_ap := v_g->>'apertura';
  v_ch := v_g->>'chiusura';
  v_pi := v_g->>'pausa_inizio';
  v_pf := v_g->>'pausa_fine';
  IF v_ap IS NULL OR v_ch IS NULL OR v_ch <= v_ap THEN
    RETURN;
  END IF;

  IF v_pi IS NOT NULL AND v_pf IS NOT NULL AND v_ap < v_pi AND v_pi < v_pf AND v_pf < v_ch THEN
    inizio := (p_data + v_ap::time) AT TIME ZONE 'Europe/Rome';
    fine   := (p_data + v_pi::time) AT TIME ZONE 'Europe/Rome';
    RETURN NEXT;
    inizio := (p_data + v_pf::time) AT TIME ZONE 'Europe/Rome';
    fine   := (p_data + v_ch::time) AT TIME ZONE 'Europe/Rome';
    RETURN NEXT;
  ELSE
    inizio := (p_data + v_ap::time) AT TIME ZONE 'Europe/Rome';
    fine   := (p_data + v_ch::time) AT TIME ZONE 'Europe/Rome';
    RETURN NEXT;
  END IF;
END;
$$;

-- 4. Secondi di [p_da, p_a] che cadono dentro le finestre di lavoro.
CREATE OR REPLACE FUNCTION secondi_lavorativi(p_org uuid, p_da timestamptz, p_a timestamptz)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(floor(sum(GREATEST(0,
           extract(epoch FROM (LEAST(p_a, f.fine) - GREATEST(p_da, f.inizio)))
         ))), 0)::integer
  FROM generate_series(
         (p_da AT TIME ZONE 'Europe/Rome')::date,
         (p_a  AT TIME ZONE 'Europe/Rome')::date,
         interval '1 day'
       ) AS d,
       LATERAL finestre_giorno(p_org, d::date) AS f
  WHERE p_a > p_da;
$$;

-- 5. Chiusura della giornata in cui cade p_ts. Giorno chiuso, o p_ts gia'
-- oltre la chiusura: p_ts stesso (la sessione vale zero).
CREATE OR REPLACE FUNCTION fine_giornata_lavorativa(p_org uuid, p_ts timestamptz)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT GREATEST(p_ts, COALESCE(
    (SELECT max(f.fine) FROM finestre_giorno(p_org, (p_ts AT TIME ZONE 'Europe/Rome')::date) f),
    p_ts
  ));
$$;

-- 6. I tasti dell'attivita': il tempo della sessione si conta a finestre e mai
-- oltre la chiusura del giorno in cui e' partita. Un tasto premuto a mano
-- toglie il riavvio automatico.
CREATE OR REPLACE FUNCTION set_stato_attivita(p_id uuid, p_stato text)
RETURNS TABLE (stato text, avviato_at timestamptz, secondi_lavorati integer)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_stato NOT IN ('programmato', 'in_corso', 'bloccato', 'completato') THEN
    RAISE EXCEPTION 'Stato attivita non valido: %', p_stato;
  END IF;

  RETURN QUERY
  UPDATE eventi_calendario e
  SET
    secondi_lavorati = e.secondi_lavorati + CASE
      WHEN e.avviato_at IS NULL THEN 0
      ELSE secondi_lavorativi(
        e.organization_id,
        e.avviato_at,
        LEAST(now(), fine_giornata_lavorativa(e.organization_id, e.avviato_at))
      )
    END,
    avviato_at = CASE WHEN p_stato = 'in_corso' THEN now() ELSE NULL END,
    avvio_automatico = false,
    stato = p_stato,
    updated_at = now()
  WHERE e.id = p_id
  RETURNING e.stato, e.avviato_at, e.secondi_lavorati;
END;
$$;

-- 7. Il giro: chiude alla fine della giornata e riavvia il giorno dopo.
CREATE OR REPLACE FUNCTION cronometro_giro()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r      record;
  v_fine timestamptz;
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
            AND n.data > r.data
            AND n.stato = 'programmato'
          ORDER BY n.data, n.ora_inizio
          LIMIT 1
        );
      END IF;
    END IF;
  END LOOP;

  -- Avvio all'apertura esatta del giorno, non all'ora del giro. Un giorno
  -- chiuso non ha finestre: l'evento aspetta di essere spostato.
  UPDATE eventi_calendario e
  SET stato = 'in_corso', avviato_at = a.apertura, avvio_automatico = false, updated_at = now()
  FROM (
    SELECT x.id, min(f.inizio) AS apertura
    FROM eventi_calendario x, LATERAL finestre_giorno(x.organization_id, x.data) f
    WHERE x.avvio_automatico
      AND x.stato = 'programmato'
      AND x.data <= (now() AT TIME ZONE 'Europe/Rome')::date
    GROUP BY x.id
  ) a
  WHERE e.id = a.id AND a.apertura <= now();
END;
$$;

REVOKE ALL ON FUNCTION cronometro_giro() FROM public, anon, authenticated;

SELECT cron.schedule('cronometro-giro', '*/5 * * * *', $cron$ SELECT public.cronometro_giro() $cron$);
