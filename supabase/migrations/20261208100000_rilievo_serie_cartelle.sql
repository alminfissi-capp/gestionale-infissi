-- Serie attivate e cartelle di accessori per la voce disegnata del rilievo.
-- Spec: docs/superpowers/specs/2026-12-08-serie-e-cartelle-accessori-design.md
-- La cartella e' collegata alla serie dei profili (fp_serie.fp_id); l'accessorio porta la
-- "serie" del catalogo accessori di FP PRO (testo) solo per distinguere codici uguali.

CREATE TABLE IF NOT EXISTS rilievo_serie_attive (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid        NOT NULL DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  serie_fp_id      integer     NOT NULL,
  ordine           integer     NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, serie_fp_id)
);

-- Disattivare una serie non cancella le sue cartelle: non c'e' legame col record sopra.
CREATE TABLE IF NOT EXISTS rilievo_cartelle_accessori (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid        NOT NULL DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  serie_fp_id      integer     NOT NULL,
  nome             text        NOT NULL CHECK (btrim(nome) <> ''),
  ordine           integer     NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rilievo_cartelle_accessori_serie_idx ON rilievo_cartelle_accessori (organization_id, serie_fp_id);

CREATE TABLE IF NOT EXISTS rilievo_cartelle_accessori_voci (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid        NOT NULL DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  cartella_id      uuid        NOT NULL REFERENCES rilievo_cartelle_accessori(id) ON DELETE CASCADE,
  codice           text        NOT NULL,
  serie_accessorio text        NOT NULL DEFAULT '',
  descrizione      text,
  ordine           integer     NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cartella_id, codice, serie_accessorio)
);
CREATE INDEX IF NOT EXISTS rilievo_cartelle_accessori_voci_org_idx ON rilievo_cartelle_accessori_voci (organization_id);

ALTER TABLE rilievo_serie_attive ENABLE ROW LEVEL SECURITY;
ALTER TABLE rilievo_cartelle_accessori ENABLE ROW LEVEL SECURITY;
ALTER TABLE rilievo_cartelle_accessori_voci ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_access" ON rilievo_serie_attive
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
CREATE POLICY "org_access" ON rilievo_cartelle_accessori
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
CREATE POLICY "org_access" ON rilievo_cartelle_accessori_voci
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
