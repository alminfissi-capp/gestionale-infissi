-- Anticipo libero: una fattura anticipata che non nasce da una commessa registrata.
-- Senza commesse non ci sono acconti da spuntare, quindi quanto la banca ha già
-- recuperato si scrive a mano qui. Per gli anticipi collegati a commesse resta 0:
-- il rientro si ricava dagli acconti trattenuti, mai dalle due cose insieme.
-- Default 0: nessun numero si muove al deploy.
ALTER TABLE anticipi_fattura ADD COLUMN IF NOT EXISTS rientrato_libero numeric NOT NULL DEFAULT 0;
