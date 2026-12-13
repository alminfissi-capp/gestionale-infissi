-- Archivio inox: riga collegata a un articolo del Magazzino di un altro fornitore (spec 2026-12-13-inox-altri-fornitori)
ALTER TABLE inox_articoli ADD COLUMN IF NOT EXISTS fornitore_id uuid REFERENCES fornitori(id) ON DELETE SET NULL;
