-- Una vetrina appartiene sempre a un progetto della sua stessa organizzazione (revisione 2026-12-12).
alter table public.inox_progetti
  add constraint inox_progetti_id_org_key unique (id, organization_id);

alter table public.inox_vetrine
  add constraint inox_vetrine_progetto_stessa_org_fkey
  foreign key (progetto_id, organization_id) references public.inox_progetti (id, organization_id) on delete cascade;
