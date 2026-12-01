-- Distinta della banca allegata all'anticipo fattura (PDF su Storage, bucket
-- commesse-docs, percorso {orgId}/anticipi/{anticipoId}/{ts}.pdf).
-- Resta anche ad anticipo rimborsato; si cancella solo eliminando l'anticipo.
ALTER TABLE anticipi_fattura ADD COLUMN IF NOT EXISTS distinta_path text;
