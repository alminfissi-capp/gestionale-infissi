-- Pannelli delle strutture FP PRO calcolati una volta, quando il ponte scrive l'albero.
-- Prima fp_pannelli_strutture() scorreva ogni volta tutti gli alberi (~4.700 strutture, 39 MB):
-- 11,8 s da utente collegato, oltre il limite di 8 s ("canceling statement due to statement timeout").
-- Tabella a parte: aggiornare fp_strutture cambierebbe segno_server e i tablet riscaricherebbero tutto.

-- Codici DXF dei pannelli (pezzi tipo 8500) nell'albero, uno per pezzo (servono i conteggi)
CREATE OR REPLACE FUNCTION fp_pannelli_albero(albero jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  WITH RECURSIVE nodi AS (
    SELECT jsonb_array_elements(CASE WHEN jsonb_typeof(albero) = 'array' THEN albero ELSE '[]'::jsonb END) AS n
    UNION ALL
    SELECT jsonb_array_elements(CASE WHEN jsonb_typeof(n->'figli') = 'array' THEN n->'figli' ELSE '[]'::jsonb END) FROM nodi
  )
  SELECT coalesce(array_agg(p->>'dxf'), '{}')
  FROM nodi, jsonb_array_elements(CASE WHEN jsonb_typeof(n->'pezzi') = 'array' THEN n->'pezzi' ELSE '[]'::jsonb END) p
  WHERE (p->>'tipo')::int = 8500 AND coalesce(p->>'dxf', '') <> ''
$$;

CREATE TABLE IF NOT EXISTS fp_strutture_pannelli (
  struttura_id     uuid   PRIMARY KEY REFERENCES fp_strutture(id) ON DELETE CASCADE,
  organization_id  uuid   NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  pannelli         text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS fp_strutture_pannelli_org_idx ON fp_strutture_pannelli (organization_id);
ALTER TABLE fp_strutture_pannelli ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_access" ON fp_strutture_pannelli;
CREATE POLICY "org_access" ON fp_strutture_pannelli FOR SELECT USING (organization_id = get_user_organization_id());

-- Il ponte scrive con la service role: il trigger scrive la tabella come proprietario.
CREATE OR REPLACE FUNCTION fp_strutture_pannelli_aggiorna() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  INSERT INTO fp_strutture_pannelli (struttura_id, organization_id, pannelli)
  VALUES (NEW.id, NEW.organization_id, fp_pannelli_albero(NEW.albero))
  ON CONFLICT (struttura_id) DO UPDATE SET organization_id = EXCLUDED.organization_id, pannelli = EXCLUDED.pannelli;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS fp_strutture_pannelli ON fp_strutture;
CREATE TRIGGER fp_strutture_pannelli AFTER INSERT OR UPDATE OF albero, organization_id ON fp_strutture
  FOR EACH ROW EXECUTE FUNCTION fp_strutture_pannelli_aggiorna();

-- Una volta per le strutture che ci sono gia' (non tocca fp_strutture)
SET statement_timeout = 0;
INSERT INTO fp_strutture_pannelli (struttura_id, organization_id, pannelli)
SELECT id, organization_id, fp_pannelli_albero(albero) FROM fp_strutture
ON CONFLICT (struttura_id) DO UPDATE SET pannelli = EXCLUDED.pannelli;
