-- Lettore prezzi ESP sui PC dell'ufficio: coda di richieste + funzioni a token per il PC.
-- Spec: docs/superpowers/specs/2026-12-13-lettore-esp-pc-design.md
-- Il PC usa solo la chiave pubblica + il suo token: legge e scrive esclusivamente tramite le tre funzioni.

CREATE TABLE IF NOT EXISTS esp_lettori (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  nome               text        NOT NULL,
  priorita           integer     NOT NULL DEFAULT 1 CHECK (priorita BETWEEN 1 AND 9),
  token_hash         text        NOT NULL UNIQUE,
  ultimo_segnale_at  timestamptz,
  versione           text,
  n_ordine           text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS esp_richieste (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  codice           text        NOT NULL,
  reparto          integer,
  stato            text        NOT NULL DEFAULT 'in_attesa'
                   CHECK (stato IN ('in_attesa', 'in_corso', 'completata', 'non_trovato', 'errore')),
  risultato        jsonb,
  errore           text,
  lettore_id       uuid        REFERENCES esp_lettori(id) ON DELETE SET NULL,
  creata_at        timestamptz NOT NULL DEFAULT now(),
  presa_at         timestamptz,
  finita_at        timestamptz
);
CREATE INDEX IF NOT EXISTS esp_richieste_coda_idx ON esp_richieste (organization_id, stato, creata_at);

-- Lettura per l'organizzazione (stato in Collegamenti); nessuna scrittura dal browser
ALTER TABLE esp_lettori ENABLE ROW LEVEL SECURITY;
ALTER TABLE esp_richieste ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org_lettura" ON esp_lettori FOR SELECT TO authenticated USING (organization_id = get_user_organization_id());
CREATE POLICY "org_lettura" ON esp_richieste FOR SELECT TO authenticated USING (organization_id = get_user_organization_id());

-- Il lettore che possiede il token (null se il token e' sbagliato)
CREATE OR REPLACE FUNCTION esp_lettore_da_token(p_token text) RETURNS esp_lettori
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM esp_lettori
  WHERE p_token IS NOT NULL AND length(p_token) >= 32
    AND token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;
REVOKE ALL ON FUNCTION esp_lettore_da_token(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION esp_lettore_segnale(p_token text, p_versione text, p_n_ordine text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l esp_lettori;
BEGIN
  l := esp_lettore_da_token(p_token);
  IF l.id IS NULL THEN RETURN false; END IF;
  UPDATE esp_lettori SET ultimo_segnale_at = now(), versione = left(p_versione, 40),
    n_ordine = coalesce(left(p_n_ordine, 20), n_ordine)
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
  UPDATE esp_lettori SET ultimo_segnale_at = now() WHERE esp_lettori.id = l.id;

  -- PC caduto a meta' lettura; richieste che WinStudio non aspetta piu' (attesa max 90 s); pulizia 7 giorni
  UPDATE esp_richieste SET stato = 'errore', errore = 'Il PC si e'' fermato a meta'' lettura', finita_at = now()
  WHERE organization_id = l.organization_id AND stato = 'in_corso' AND presa_at < now() - interval '3 minutes';
  UPDATE esp_richieste SET stato = 'errore', errore = 'Nessun PC l''ha presa in tempo', finita_at = now()
  WHERE organization_id = l.organization_id AND stato = 'in_attesa' AND creata_at < now() - interval '100 seconds';
  DELETE FROM esp_richieste
  WHERE organization_id = l.organization_id AND stato NOT IN ('in_attesa', 'in_corso') AND creata_at < now() - interval '7 days';

  -- La riserva lavora solo se nessun lettore di priorita' migliore e' acceso (una sola sessione Edilsider)
  IF EXISTS (SELECT 1 FROM esp_lettori o WHERE o.organization_id = l.organization_id AND o.priorita < l.priorita
             AND o.ultimo_segnale_at > now() - interval '90 seconds') THEN
    RETURN;
  END IF;

  SELECT * INTO r FROM esp_richieste q
  WHERE q.organization_id = l.organization_id AND q.stato = 'in_attesa'
  ORDER BY q.creata_at LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF r.id IS NULL THEN RETURN; END IF;

  UPDATE esp_richieste SET stato = 'in_corso', presa_at = now(), lettore_id = l.id WHERE esp_richieste.id = r.id;
  id := r.id; codice := r.codice; reparto := r.reparto;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION esp_lettore_chiudi(p_token text, p_id uuid, p_stato text, p_risultato jsonb, p_errore text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l esp_lettori;
BEGIN
  l := esp_lettore_da_token(p_token);
  IF l.id IS NULL OR p_stato NOT IN ('completata', 'non_trovato', 'errore') THEN RETURN false; END IF;
  UPDATE esp_richieste SET stato = p_stato, risultato = p_risultato, errore = left(p_errore, 500), finita_at = now()
  WHERE id = p_id AND lettore_id = l.id AND stato = 'in_corso';
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION esp_lettore_segnale(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION esp_lettore_prendi(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION esp_lettore_chiudi(text, uuid, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION esp_lettore_segnale(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION esp_lettore_prendi(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION esp_lettore_chiudi(text, uuid, text, jsonb, text) TO anon, authenticated;
