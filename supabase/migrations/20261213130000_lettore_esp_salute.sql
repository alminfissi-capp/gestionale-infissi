-- Lettore ESP, correzioni della revisione:
-- - salute del lettore (ultimo_ok_at): un principale acceso ma che non entra in Edilsider non blocca piu' la riserva
-- - due lettori con la stessa priorita': lavora quello con id minore (una sola sessione Edilsider)
-- - non si leggono richieste che WinStudio non aspetta piu' (oltre 80 s)
-- - nomi unici per organizzazione; risultato al massimo 16 kB
ALTER TABLE esp_lettori ADD COLUMN IF NOT EXISTS ultimo_ok_at timestamptz;
ALTER TABLE esp_lettori ADD CONSTRAINT esp_lettori_nome_unico UNIQUE (organization_id, nome);

DROP FUNCTION IF EXISTS esp_lettore_segnale(text, text, text);
CREATE OR REPLACE FUNCTION esp_lettore_segnale(p_token text, p_versione text, p_n_ordine text, p_pronto boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l esp_lettori;
BEGIN
  l := esp_lettore_da_token(p_token);
  IF l.id IS NULL THEN RETURN false; END IF;
  UPDATE esp_lettori SET ultimo_segnale_at = now(), versione = left(p_versione, 40),
    n_ordine = coalesce(left(p_n_ordine, 20), n_ordine),
    ultimo_ok_at = CASE WHEN p_pronto THEN now() ELSE ultimo_ok_at END
  WHERE id = l.id;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION esp_lettore_prendi(p_token text) RETURNS TABLE (id uuid, codice text, reparto integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE l esp_lettori; r esp_richieste;
BEGIN
  l := esp_lettore_da_token(p_token);
  IF l.id IS NULL THEN RETURN; END IF;
  -- chi chiede lavoro e' vivo e in grado di lavorare (il lettore non chiede se Edilsider non lo fa entrare)
  UPDATE esp_lettori SET ultimo_segnale_at = now(), ultimo_ok_at = now() WHERE esp_lettori.id = l.id;

  UPDATE esp_richieste SET stato = 'errore', errore = 'Il PC si e'' fermato a meta'' lettura', finita_at = now()
  WHERE organization_id = l.organization_id AND stato = 'in_corso' AND presa_at < now() - interval '3 minutes';
  UPDATE esp_richieste SET stato = 'errore', errore = 'Nessun PC l''ha presa in tempo', finita_at = now()
  WHERE organization_id = l.organization_id AND stato = 'in_attesa' AND creata_at < now() - interval '80 seconds';
  DELETE FROM esp_richieste
  WHERE organization_id = l.organization_id AND stato NOT IN ('in_attesa', 'in_corso') AND creata_at < now() - interval '7 days';

  -- Lavora solo il lettore migliore tra quelli sani (priorita', poi id): una sola sessione Edilsider
  IF EXISTS (SELECT 1 FROM esp_lettori o WHERE o.organization_id = l.organization_id AND o.id <> l.id
             AND (o.priorita < l.priorita OR (o.priorita = l.priorita AND o.id < l.id))
             AND o.ultimo_segnale_at > now() - interval '90 seconds'
             AND o.ultimo_ok_at > now() - interval '90 seconds') THEN
    RETURN;
  END IF;

  SELECT * INTO r FROM esp_richieste q
  WHERE q.organization_id = l.organization_id AND q.stato = 'in_attesa' AND q.creata_at > now() - interval '80 seconds'
  ORDER BY q.creata_at LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF r.id IS NULL THEN RETURN; END IF;

  UPDATE esp_richieste SET stato = 'in_corso', presa_at = now(), lettore_id = l.id WHERE esp_richieste.id = r.id;
  id := r.id; codice := r.codice; reparto := r.reparto;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION esp_lettore_chiudi(p_token text, p_id uuid, p_stato text, p_risultato jsonb, p_errore text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l esp_lettori; v_stato text := p_stato; v_risultato jsonb := p_risultato; v_errore text := p_errore;
BEGIN
  l := esp_lettore_da_token(p_token);
  IF l.id IS NULL OR p_stato NOT IN ('completata', 'non_trovato', 'errore') THEN RETURN false; END IF;
  IF v_risultato IS NOT NULL AND pg_column_size(v_risultato) > 16384 THEN
    v_stato := 'errore'; v_risultato := NULL; v_errore := 'Risultato troppo grande';
  END IF;
  UPDATE esp_richieste SET stato = v_stato, risultato = v_risultato, errore = left(v_errore, 500), finita_at = now()
  WHERE id = p_id AND lettore_id = l.id AND stato = 'in_corso';
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION esp_lettore_segnale(text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION esp_lettore_segnale(text, text, text, boolean) TO anon, authenticated;
