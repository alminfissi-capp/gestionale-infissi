-- Certificati e file di lavorazione delle commesse: qualsiasi formato (DXF,
-- STEP, ZIP...). Il bucket resta privato e il limite resta 20 MB. I file dei
-- fornitori dal link /o/ restano limitati a PDF e immagini dal codice
-- (validaFileFornitore + registraCaricamento), non dal bucket.
update storage.buckets
set allowed_mime_types = null
where id = 'commesse-docs';
