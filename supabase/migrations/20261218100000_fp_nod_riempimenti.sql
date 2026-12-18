-- ============================================================
-- 20261218100000_fp_nod_riempimenti.sql
-- Coppie profilo + vetro/pannello dei NOD di FP PRO (GLASSES.NOD, PANELS.NOD): distanza fra il bordo
-- del riempimento e la luce del profilo che lo tiene (negativo = entra nel profilo). La trasmittanza
-- la usa per luce, Ag e Lg come FP PRO (lib/fppro/nod.ts). Le scrive il ponte in sola lettura.
-- valori = tutti i valori trovati per la coppia (FP PRO ha doppioni, a volte diversi: allora la voce si blocca).
-- ============================================================

CREATE TABLE IF NOT EXISTS fp_nod_riempimenti (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  profilo          text NOT NULL,
  riempimento      text NOT NULL,
  valori           numeric[] NOT NULL DEFAULT '{}',
  origine          text,
  presente         boolean NOT NULL DEFAULT true,
  sincronizzato_at timestamptz NOT NULL DEFAULT now(),
  segno_server     timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id, profilo, riempimento)
);

ALTER TABLE fp_nod_riempimenti ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fp_nod_riempimenti_select ON fp_nod_riempimenti;
CREATE POLICY fp_nod_riempimenti_select ON fp_nod_riempimenti FOR SELECT USING (organization_id = get_user_organization_id());
DROP TRIGGER IF EXISTS fp_nod_riempimenti_segno_server ON fp_nod_riempimenti;
CREATE TRIGGER fp_nod_riempimenti_segno_server BEFORE INSERT OR UPDATE ON fp_nod_riempimenti
  FOR EACH ROW EXECUTE FUNCTION imposta_segno_server();
