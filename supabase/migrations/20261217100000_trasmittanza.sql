-- ============================================================
-- 20261217100000_trasmittanza.sql
-- Certificati di trasmittanza dal rilievo (spec 2026-12-17-certificati-trasmittanza-design.md).
-- Le fp_* le scrive il ponte in sola lettura da FP PRO:
-- 1. fp_trasmittanze_incroci = Uf per incrocio di profili (MySQL termotrasmprofcomb)
-- 2. fp_psi_vetri            = Psi del bordo vetro (MySQL trasmlinearevetri)
-- 3. fp_comuni_zone          = comuni con zona climatica (MySQL trasmtermica_comuni)
-- Poi i parametri del vetro sul rilievo/voce e i certificati emessi (fotografia).
-- ============================================================

CREATE TABLE IF NOT EXISTS fp_trasmittanze_incroci (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  fp_id            integer NOT NULL,
  uf               numeric,
  profili          jsonb NOT NULL DEFAULT '[]',
  binario          integer NOT NULL DEFAULT 0,
  variante         text,
  presente         boolean NOT NULL DEFAULT true,
  sincronizzato_at timestamptz NOT NULL DEFAULT now(),
  dati             jsonb NOT NULL DEFAULT '{}',
  impronta         text,
  segno_server     timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id, fp_id)
);

CREATE TABLE IF NOT EXISTS fp_psi_vetri (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  fp_id            integer NOT NULL,
  materiale        integer,
  basso_emissivo   boolean NOT NULL DEFAULT false,
  canalina_calda   boolean NOT NULL DEFAULT false,
  psi              numeric,
  presente         boolean NOT NULL DEFAULT true,
  sincronizzato_at timestamptz NOT NULL DEFAULT now(),
  dati             jsonb NOT NULL DEFAULT '{}',
  impronta         text,
  segno_server     timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id, fp_id)
);

CREATE TABLE IF NOT EXISTS fp_comuni_zone (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  fp_id            integer NOT NULL,
  comune           text,
  provincia_fp_id  integer,
  zona             text,
  gradi_giorno     numeric,
  presente         boolean NOT NULL DEFAULT true,
  sincronizzato_at timestamptz NOT NULL DEFAULT now(),
  dati             jsonb NOT NULL DEFAULT '{}',
  impronta         text,
  segno_server     timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id, fp_id)
);
CREATE INDEX IF NOT EXISTS fp_comuni_zone_comune ON fp_comuni_zone (organization_id, comune);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fp_trasmittanze_incroci', 'fp_psi_vetri', 'fp_comuni_zone'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (organization_id = get_user_organization_id())', t || '_select', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_segno_server', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION imposta_segno_server()', t || '_segno_server', t);
  END LOOP;
END $$;

-- Parametri del vetro (Ug, basso emissivo, canalina calda) e zona: sul rilievo e, se diversi, sulla voce.
-- Colonne separate: la sincronizzazione delle voci dal telefono non le tocca.
ALTER TABLE rilievi_veloci ADD COLUMN IF NOT EXISTS trasmittanza jsonb;
ALTER TABLE rilievo_veloce_voci ADD COLUMN IF NOT EXISTS trasmittanza jsonb;

-- Certificati emessi: fotografia dei valori al momento della stampa, mai ricalcolata.
CREATE TABLE IF NOT EXISTS rilievo_certificati_trasmittanza (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT get_user_organization_id(),
  rilievo_id       uuid NOT NULL REFERENCES rilievi_veloci(id) ON DELETE CASCADE,
  creato_at        timestamptz NOT NULL DEFAULT now(),
  creato_da        uuid,
  dati             jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS rilievo_certificati_trasmittanza_rilievo ON rilievo_certificati_trasmittanza (organization_id, rilievo_id);
ALTER TABLE rilievo_certificati_trasmittanza ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rilievo_certificati_trasmittanza_select ON rilievo_certificati_trasmittanza;
CREATE POLICY rilievo_certificati_trasmittanza_select ON rilievo_certificati_trasmittanza
  FOR SELECT USING (organization_id = get_user_organization_id());
DROP POLICY IF EXISTS rilievo_certificati_trasmittanza_insert ON rilievo_certificati_trasmittanza;
CREATE POLICY rilievo_certificati_trasmittanza_insert ON rilievo_certificati_trasmittanza
  FOR INSERT WITH CHECK (organization_id = get_user_organization_id());
