-- Archivio articoli inox (profili, accessori, vetri) collegato al catalogo ESP.
-- Spec: docs/superpowers/specs/2026-12-13-archivio-inox-esp-design.md
-- Un codice ESP 'proposto' non da' prezzo finche' non e' 'confermato'; un errore ESP tiene l'ultimo prezzo.

CREATE TABLE IF NOT EXISTS inox_articoli (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     uuid        NOT NULL DEFAULT get_user_organization_id() REFERENCES organizations(id) ON DELETE CASCADE,
  tipo                text        NOT NULL CHECK (tipo IN ('profilo', 'accessorio', 'vetro')),
  codice              text,
  codice_esp          text,
  reparto_esp         integer,
  stato_codice        text        CHECK (stato_codice IN ('proposto', 'confermato')),
  tubo                text,
  finitura            text        CHECK (finitura IN ('sat', 'grezzo')),
  descrizione         text        NOT NULL DEFAULT '',
  immagine_url        text,
  um_esp              text,
  lunghezza_barra_mm  numeric,
  prezzo_esp          numeric,
  prezzo_at           timestamptz,
  prezzo_errore       boolean     NOT NULL DEFAULT false,
  costo_manuale       numeric     CHECK (costo_manuale IS NULL OR costo_manuale >= 0),
  spessore            numeric,
  q                   numeric,
  m                   text,
  ordine              integer     NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (tipo <> 'profilo' OR (tubo IS NOT NULL AND finitura IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS inox_articoli_profilo_unico ON inox_articoli (organization_id, tubo, finitura) WHERE tipo = 'profilo';
CREATE INDEX IF NOT EXISTS inox_articoli_org_idx ON inox_articoli (organization_id, tipo, ordine);

ALTER TABLE inox_articoli ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org_access" ON inox_articoli
  FOR ALL USING (organization_id = get_user_organization_id()) WITH CHECK (organization_id = get_user_organization_id());
