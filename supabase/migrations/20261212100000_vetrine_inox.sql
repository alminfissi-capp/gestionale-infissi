-- Vetrine inox in "Rilievi e progettazione".
-- Spec: docs/superpowers/specs/2026-12-12-vetrine-inox-design.md
-- Il progetto della vetrina e' il JSON del motore inox (schema inox-serramento/2); il listino
-- dell'organizzazione si copia nel progetto alla creazione, cosi' il calcolo resta rifacibile.

CREATE TABLE IF NOT EXISTS inox_listino (
  organization_id  uuid        PRIMARY KEY DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  dati             jsonb       NOT NULL,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inox_progetti (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    uuid        NOT NULL DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  nome               text        NOT NULL CHECK (btrim(nome) <> ''),
  cliente_snapshot   jsonb       NOT NULL,
  config_prev_fp_id  integer,
  percentuali        jsonb,
  listino            jsonb       NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inox_progetti_org_idx ON inox_progetti (organization_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS inox_vetrine (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid        NOT NULL DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  progetto_id      uuid        NOT NULL REFERENCES inox_progetti(id) ON DELETE CASCADE,
  ordine           integer     NOT NULL DEFAULT 0,
  posizione        text        NOT NULL DEFAULT '',
  quantita         integer     NOT NULL DEFAULT 1 CHECK (quantita > 0),
  progetto         jsonb       NOT NULL,
  minuti           jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inox_vetrine_progetto_idx ON inox_vetrine (progetto_id);
CREATE INDEX IF NOT EXISTS inox_vetrine_org_idx ON inox_vetrine (organization_id);

-- Righe del preventivo nate da una vetrina inox (separate da config_fppro, che va verso FP PRO)
ALTER TABLE articoli_preventivo ADD COLUMN IF NOT EXISTS config_inox jsonb;

ALTER TABLE inox_listino ENABLE ROW LEVEL SECURITY;
ALTER TABLE inox_progetti ENABLE ROW LEVEL SECURITY;
ALTER TABLE inox_vetrine ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_access" ON inox_listino
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
CREATE POLICY "org_access" ON inox_progetti
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
CREATE POLICY "org_access" ON inox_vetrine
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
