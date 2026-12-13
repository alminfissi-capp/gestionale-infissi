-- Vetrine in inox (satinato, lucido, grezzo) o ferro (nero, zincato). Spec 2026-12-13-vetrine-materiali-finiture
ALTER TABLE inox_articoli DROP CONSTRAINT IF EXISTS inox_articoli_finitura_check;
ALTER TABLE inox_articoli ADD CONSTRAINT inox_articoli_finitura_check
  CHECK (finitura IN ('sat', 'lucido', 'grezzo', 'nero', 'zincato'));
ALTER TABLE inox_vetrine ADD COLUMN IF NOT EXISTS materiale text NOT NULL DEFAULT 'inox';
ALTER TABLE inox_vetrine DROP CONSTRAINT IF EXISTS inox_vetrine_materiale_check;
ALTER TABLE inox_vetrine ADD CONSTRAINT inox_vetrine_materiale_check CHECK (materiale IN ('inox', 'ferro'));
