-- Eén keer uitvoeren in Supabase: SQL Editor -> New query -> Run.
-- Eén tabel met sleutel/waarde-rijen; de server leest en schrijft hem met de secret key.
create table if not exists public.letterduel_kv (
  k text primary key,
  v jsonb not null
);

-- Row Level Security aan, zonder policies: de publieke (anon) sleutel kan er
-- niets mee. Alleen de server, met de secret/service_role key, kan erbij.
alter table public.letterduel_kv enable row level security;

-- Nieuwe Supabase-projecten geven API-rollen niet meer vanzelf rechten op
-- nieuwe tabellen. Zonder deze regel faalt de server met "permission denied".
grant select, insert, update, delete on table public.letterduel_kv to service_role;
