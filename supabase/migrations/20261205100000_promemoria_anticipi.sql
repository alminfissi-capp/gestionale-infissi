-- Promemoria di pagamento ai clienti delle fatture anticipate.
-- Automatici a 15, 10 e 5 giorni dalla scadenza se l'interruttore dell'anticipo e'
-- acceso, oppure a mano. Ogni invio resta registrato: e' quello che impedisce al
-- giro giornaliero di mandare due volte lo stesso promemoria.

-- Il conto su cui il cliente deve pagare: e' quello della banca che ha anticipato.
ALTER TABLE linee_credito ADD COLUMN IF NOT EXISTS iban text;

ALTER TABLE anticipi_fattura
  ADD COLUMN IF NOT EXISTS promemoria_attivi boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS promemoria_email  text,
  ADD COLUMN IF NOT EXISTS promemoria_nome   text;

CREATE TABLE IF NOT EXISTS promemoria_anticipi (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  anticipo_id      uuid        NOT NULL REFERENCES anticipi_fattura(id) ON DELETE CASCADE,
  tipo             text        NOT NULL CHECK (tipo IN ('15', '10', '5', 'manuale')),
  email            text        NOT NULL,
  importo          numeric(12,2),
  inviato_at       timestamptz NOT NULL DEFAULT now()
);

-- Un solo promemoria automatico per soglia: anche se il giro parte due volte.
CREATE UNIQUE INDEX IF NOT EXISTS promemoria_anticipi_soglia_unica
  ON promemoria_anticipi (anticipo_id, tipo) WHERE tipo <> 'manuale';
CREATE INDEX IF NOT EXISTS promemoria_anticipi_org_idx ON promemoria_anticipi (organization_id);

ALTER TABLE promemoria_anticipi ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org_access" ON promemoria_anticipi
  FOR ALL USING (organization_id = get_user_organization_id());

-- Giro giornaliero alle 7:00 UTC (8:00 d'inverno, 9:00 d'estate in Italia).
-- Riusa il segreto del Vault del giro fatture (20261014100000).
select cron.schedule(
  'promemoria-anticipi',
  '0 7 * * *',
  $cron$
  select net.http_post(
    url := 'https://gestionale-infissi.vercel.app/api/cron/promemoria-anticipi',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_sync_fatture')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
