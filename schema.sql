-- =====================================================================
--  WIP – Work in Progress  ·  Database schema for Supabase
--  Run this whole file ONCE in: Supabase Dashboard → SQL Editor → New query
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

-- One row per login (coordinator or beneficiary)
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text unique not null,
  full_name   text not null,
  role        text not null check (role in ('coordinator','beneficiary')),
  created_at  timestamptz not null default now()
);

-- One row per beneficiary / business
create table if not exists public.beneficiaries (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid unique references public.profiles(id) on delete set null,
  edition               text,                  -- cohort, e.g. A2, A3
  city                  text default 'Aleppo', -- WIP city
  owner_name            text not null,
  phone                 text,
  marital_status        text,                  -- single / married / ...
  governorate           text,
  area                  text,
  district              text,
  address               text,
  business_name         text,
  business_description  text,
  business_name_ar      text,                  -- Arabic version (shown when the app is in Arabic)
  business_description_ar text,
  sector                text,                  -- industrial sector
  geographic_area       text,                  -- Aleppo / Aleppo countryside / Idlib ...
  is_breadwinner        boolean,
  dependents            integer,               -- N. family members
  employees             integer,               -- N. employees (0 = only himself/herself)
  business_start_date   date,
  program_start_date    date not null,          -- start of the 2-year programme
  program_months        integer not null default 24,
  loan_amount           numeric,               -- loan (empty if none)
  grant_amount          numeric,               -- grant (empty if none)
  currency              text default 'SYP',
  active                boolean not null default true,
  created_at            timestamptz not null default now()
);

-- Private notes: visible ONLY to coordinators (never to the beneficiary)
create table if not exists public.private_notes (
  beneficiary_id   uuid primary key references public.beneficiaries(id) on delete cascade,
  notes            text,
  updated_at       timestamptz not null default now()
);

-- One monthly report per beneficiary per month (sales sheet + follow-up questions)
create table if not exists public.monthly_reports (
  id               uuid primary key default gen_random_uuid(),
  beneficiary_id   uuid not null references public.beneficiaries(id) on delete cascade,
  month            date not null check (extract(day from month) = 1),  -- always the 1st of the month
  sales            jsonb not null default '[]'::jsonb,   -- [{day, item, qty, price, unit_cost}]
  assets           jsonb not null default '[]'::jsonb,   -- [{name, price, years}]
  workers          jsonb not null default '[]'::jsonb,   -- [{role, cost}]
  costs            jsonb not null default '{}'::jsonb,   -- {water, electricity, phone, fuel, rent, maintenance, advertising, other}
  answers          jsonb not null default '{}'::jsonb,   -- follow-up form questions
  total_sales      numeric not null default 0,
  total_costs      numeric not null default 0,
  profit           numeric not null default 0,
  status           text not null default 'draft' check (status in ('draft','submitted')),
  submitted_at     timestamptz,
  created_by       uuid references public.profiles(id),
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  unique (beneficiary_id, month)
);

-- Loan repayments (one row per payment)
create table if not exists public.repayments (
  id               uuid primary key default gen_random_uuid(),
  beneficiary_id   uuid not null references public.beneficiaries(id) on delete cascade,
  paid_on          date not null default current_date,
  amount           numeric not null check (amount > 0),
  note             text,
  recorded_by      uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);
create index if not exists repayments_benef_idx on public.repayments(beneficiary_id, paid_on);

-- Visits by coordinators / coaches
create table if not exists public.visits (
  id               uuid primary key default gen_random_uuid(),
  beneficiary_id   uuid not null references public.beneficiaries(id) on delete cascade,
  visit_date       date not null default current_date,
  coach_id         uuid references public.profiles(id),
  coach_name       text,
  notes            text,
  challenges       text,
  suggestions      text,
  created_at       timestamptz not null default now()
);

-- Photos and videos (files live in Storage bucket "media")
create table if not exists public.media (
  id               uuid primary key default gen_random_uuid(),
  beneficiary_id   uuid not null references public.beneficiaries(id) on delete cascade,
  visit_id         uuid references public.visits(id) on delete cascade,
  report_id        uuid references public.monthly_reports(id) on delete cascade,
  path             text not null unique,       -- "<beneficiary_id>/<file>"
  kind             text not null check (kind in ('image','video')),
  caption          text,
  uploaded_by      uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);

create index if not exists monthly_reports_benef_idx on public.monthly_reports(beneficiary_id, month);
create index if not exists visits_benef_idx          on public.visits(beneficiary_id, visit_date);
create index if not exists media_benef_idx           on public.media(beneficiary_id, created_at);

-- keep updated_at fresh
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists monthly_reports_touch on public.monthly_reports;
create trigger monthly_reports_touch before update on public.monthly_reports
  for each row execute function public.touch_updated_at();

-- ---------- Helper functions (used by the security rules) -------------

create or replace function public.is_coordinator() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'coordinator');
$$;

create or replace function public.my_beneficiary_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.beneficiaries where user_id = auth.uid() limit 1;
$$;

-- Dashboard view: one line per beneficiary with counts.
-- security_invoker = the security rules of the person asking apply.
drop view if exists public.beneficiary_overview;
create view public.beneficiary_overview
with (security_invoker = true) as
select b.*,
       p.username,
       (select count(*) from public.visits v where v.beneficiary_id = b.id)                    as visit_count,
       (select max(visit_date) from public.visits v where v.beneficiary_id = b.id)             as last_visit,
       (select count(*) from public.monthly_reports r
          where r.beneficiary_id = b.id and r.status = 'submitted')                            as reports_submitted,
       (select max(month) from public.monthly_reports r
          where r.beneficiary_id = b.id and r.status = 'submitted')                            as last_report_month,
       (select r.profit from public.monthly_reports r
          where r.beneficiary_id = b.id and r.status = 'submitted'
          order by r.month desc limit 1)                                                       as last_profit,
       (select count(*) from public.media m where m.beneficiary_id = b.id)                     as media_count,
       coalesce(b.loan_amount,0) + coalesce(b.grant_amount,0)                                  as amount_received,
       (select coalesce(sum(amount),0) from public.repayments x where x.beneficiary_id = b.id) as amount_repaid,
       (select sum(r.total_sales) from public.monthly_reports r where r.beneficiary_id = b.id
          and r.status = 'submitted' and r.month > (date_trunc('month', current_date) - interval '12 months')) as income_12m,
       (select sum(r.profit) from public.monthly_reports r where r.beneficiary_id = b.id
          and r.status = 'submitted' and r.month > (date_trunc('month', current_date) - interval '12 months')) as profit_12m
from public.beneficiaries b
left join public.profiles p on p.id = b.user_id;

-- ---------- Security rules (Row Level Security) ------------------------
-- Coordinators: see and change everything.
-- Beneficiaries: see only their own business; write only their own monthly
-- reports and their own uploads.

alter table public.profiles        enable row level security;
alter table public.beneficiaries   enable row level security;
alter table public.monthly_reports enable row level security;
alter table public.visits          enable row level security;
alter table public.media           enable row level security;
alter table public.private_notes   enable row level security;
alter table public.repayments      enable row level security;

drop policy if exists repay_read  on public.repayments;
drop policy if exists repay_write on public.repayments;
create policy repay_read  on public.repayments for select
  using (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id());
create policy repay_write on public.repayments for all
  using (public.is_coordinator()) with check (public.is_coordinator());

drop policy if exists notes_all on public.private_notes;
create policy notes_all on public.private_notes for all
  using (public.is_coordinator()) with check (public.is_coordinator());

drop policy if exists profiles_read  on public.profiles;
drop policy if exists profiles_write on public.profiles;
create policy profiles_read  on public.profiles for select using (id = auth.uid() or public.is_coordinator());
create policy profiles_write on public.profiles for all    using (public.is_coordinator()) with check (public.is_coordinator());

drop policy if exists benef_read  on public.beneficiaries;
drop policy if exists benef_write on public.beneficiaries;
create policy benef_read  on public.beneficiaries for select using (user_id = auth.uid() or public.is_coordinator());
create policy benef_write on public.beneficiaries for all    using (public.is_coordinator()) with check (public.is_coordinator());

drop policy if exists reports_read   on public.monthly_reports;
drop policy if exists reports_insert on public.monthly_reports;
drop policy if exists reports_update on public.monthly_reports;
drop policy if exists reports_delete on public.monthly_reports;
create policy reports_read   on public.monthly_reports for select
  using (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id());
create policy reports_insert on public.monthly_reports for insert
  with check (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id());
create policy reports_update on public.monthly_reports for update
  using      (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id())
  with check (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id());
create policy reports_delete on public.monthly_reports for delete using (public.is_coordinator());

drop policy if exists visits_read  on public.visits;
drop policy if exists visits_write on public.visits;
create policy visits_read  on public.visits for select
  using (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id());
create policy visits_write on public.visits for all
  using (public.is_coordinator()) with check (public.is_coordinator());

drop policy if exists media_read   on public.media;
drop policy if exists media_insert on public.media;
drop policy if exists media_delete on public.media;
create policy media_read   on public.media for select
  using (public.is_coordinator() or beneficiary_id = public.my_beneficiary_id());
create policy media_insert on public.media for insert
  with check (public.is_coordinator() or (beneficiary_id = public.my_beneficiary_id() and visit_id is null));
create policy media_delete on public.media for delete
  using (public.is_coordinator() or uploaded_by = auth.uid());

-- ---------- Storage: private bucket "media" ----------------------------
-- Files are stored as  <beneficiary_id>/<random name>.jpg|.mp4
-- 50 MB per file (Supabase free-plan maximum).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 52428800, array['image/*','video/*'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists wip_media_read   on storage.objects;
drop policy if exists wip_media_insert on storage.objects;
drop policy if exists wip_media_delete on storage.objects;
create policy wip_media_read on storage.objects for select using (
  bucket_id = 'media' and (
    public.is_coordinator()
    or (storage.foldername(name))[1] = public.my_beneficiary_id()::text));
create policy wip_media_insert on storage.objects for insert with check (
  bucket_id = 'media' and (
    public.is_coordinator()
    or (storage.foldername(name))[1] = public.my_beneficiary_id()::text));
create policy wip_media_delete on storage.objects for delete using (
  bucket_id = 'media' and (public.is_coordinator() or owner = auth.uid()));

-- Done.

-- ---------- Access for logged-in users --------------------------------
-- Newer Supabase projects don't give tables to the API automatically.
-- Logged-in users get access here; the security rules above still decide
-- WHICH rows each person sees. Not-logged-in visitors (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.beneficiaries, public.monthly_reports, public.visits,
  public.media, public.repayments, public.private_notes to authenticated;
grant select on public.beneficiary_overview to authenticated;
grant execute on function public.is_coordinator(), public.my_beneficiary_id() to authenticated;
revoke all on all tables in schema public from anon;
