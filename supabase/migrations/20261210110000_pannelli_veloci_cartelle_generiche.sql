-- 1) fp_pannelli_strutture() legge i pannelli gia' calcolati (20261210100000): stesso risultato,
--    senza scorrere gli alberi.
CREATE OR REPLACE FUNCTION public.fp_pannelli_strutture()
 RETURNS TABLE(dxf text, utilizzi bigint)
 LANGUAGE sql STABLE SET search_path TO 'public'
AS $$
  SELECT d, count(*)
  FROM fp_strutture_pannelli sp
  JOIN fp_strutture s ON s.id = sp.struttura_id AND s.presente
  CROSS JOIN LATERAL unnest(sp.pannelli) d
  WHERE sp.organization_id = get_user_organization_id()
  GROUP BY 1
  ORDER BY 1
$$;

-- 2) Cartelle di accessori generiche: senza serie, valgono per tutte le serie.
ALTER TABLE rilievo_cartelle_accessori ALTER COLUMN serie_fp_id DROP NOT NULL;
COMMENT ON COLUMN rilievo_cartelle_accessori.serie_fp_id IS 'Serie dei profili (fp_serie.fp_id); NULL = cartella generica, vale per tutte le serie';
