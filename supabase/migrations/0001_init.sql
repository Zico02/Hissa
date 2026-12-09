-- Hissa schema. Runs unchanged on Supabase Postgres and on the embedded dev database.
--
-- Tenancy model: the app connects with a privileged role, then for every teacher
-- request opens a transaction that does
--     select set_config('app.teacher_id', '<uuid>', true);  set local role app_teacher;
-- From then on only the RLS policies below decide what is visible.

create schema if not exists app;

create or replace function app.current_teacher_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.teacher_id', true), '')::uuid
$$;

do $$ begin
  if not exists (select from pg_roles where rolname = 'app_teacher') then
    create role app_teacher nologin;
  end if;
end $$;
do $$ begin
  execute format('grant app_teacher to %I', current_user);
exception when others then null;
end $$;

create table teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  slug text unique,
  phone text not null unique,
  email text,
  subject text not null default '',
  bio text not null default '',
  photo_url text,
  city text not null default '',
  default_price_mad integer not null default 150 check (default_price_mad >= 0),
  session_minutes integer not null default 60 check (session_minutes between 15 and 240),
  language text not null default 'fr' check (language in ('fr','ar','en')),
  plan text not null default 'free' check (plan in ('free','pro','pro_plus')),
  plan_expires_at timestamptz,
  auto_accept boolean not null default true,
  charge_no_show boolean not null default true,
  onboarded_at timestamptz,
  created_at timestamptz not null default now()
);

create table availability_rules (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index on availability_rules (teacher_id);

create table students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete cascade,
  name text not null,
  whatsapp_phone text not null,
  parent_name text,
  language text not null default 'fr' check (language in ('fr','ar','en','ary')),
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (teacher_id, whatsapp_phone, name),
  unique (id, teacher_id)
);
create index on students (teacher_id);

create table packages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete cascade,
  name text not null,
  session_count integer not null check (session_count > 0),
  price_mad integer not null check (price_mad >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on packages (teacher_id);

create table student_packages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null,
  student_id uuid not null,
  package_id uuid references packages(id) on delete set null,
  name text not null,
  sessions_total integer not null check (sessions_total > 0),
  sessions_used integer not null default 0,
  price_mad integer not null check (price_mad >= 0),
  purchased_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  check (sessions_used between 0 and sessions_total),
  foreign key (student_id, teacher_id) references students(id, teacher_id) on delete cascade
);
create index on student_packages (teacher_id, student_id);

create table recurring_rules (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null,
  student_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  session_minutes integer not null,
  price_mad integer not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (student_id, teacher_id) references students(id, teacher_id) on delete cascade
);
create index on recurring_rules (teacher_id);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null,
  student_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('pending','scheduled','done','no_show','cancelled_student','cancelled_teacher')),
  price_mad integer not null check (price_mad >= 0),
  student_package_id uuid references student_packages(id) on delete set null,
  requested_package_id uuid references packages(id) on delete set null,
  recurring_rule_id uuid references recurring_rules(id) on delete set null,
  created_via text not null default 'manual' check (created_via in ('public_page','manual','recurring')),
  public_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (student_id, teacher_id) references students(id, teacher_id) on delete cascade
);
create index on sessions (teacher_id, starts_at);
create index on sessions (status, starts_at);
-- One live session per teacher per start time: makes double booking impossible.
create unique index sessions_no_double_booking on sessions (teacher_id, starts_at)
  where status in ('pending','scheduled');

create table payments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null,
  student_id uuid not null,
  amount_mad integer not null check (amount_mad > 0),
  method text not null check (method in ('cash','virement','cmi','other')),
  paid_at timestamptz not null default now(),
  note text,
  foreign key (student_id, teacher_id) references students(id, teacher_id) on delete cascade
);
create index on payments (teacher_id, paid_at);

create table messages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete cascade,
  student_id uuid references students(id) on delete set null,
  session_id uuid references sessions(id) on delete set null,
  type text not null check (type in ('confirmation','reminder_24h','reminder_2h','renewal','payment_reminder')),
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped_quota')),
  provider text,
  provider_message_id text,
  body text,
  billable boolean not null default true, -- counts against the plan's monthly quota
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index on messages (teacher_id, created_at);
-- The "never send the same reminder twice" guarantee lives here.
create unique index messages_one_reminder_per_session on messages (session_id, type)
  where type in ('reminder_24h','reminder_2h');

create table notifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete cascade,
  kind text not null check (kind in ('booking_new','booking_pending','student_cancelled','student_confirmed','limit_reached')),
  student_name text,
  session_starts_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (teacher_id, created_at);

-- Service-only tables (no access for app_teacher).
create table message_templates (
  type text not null,
  language text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (type, language)
);
create table otp_codes (
  phone text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- RLS ----
alter table teachers           enable row level security;
alter table availability_rules enable row level security;
alter table students           enable row level security;
alter table packages           enable row level security;
alter table student_packages   enable row level security;
alter table recurring_rules    enable row level security;
alter table sessions           enable row level security;
alter table payments           enable row level security;
alter table messages           enable row level security;
alter table notifications      enable row level security;
alter table message_templates  enable row level security;
alter table otp_codes          enable row level security;

grant usage on schema public, app to app_teacher;
grant execute on function app.current_teacher_id() to app_teacher;

-- A teacher can read their own row and edit their profile, but never their plan.
grant select on teachers to app_teacher;
grant update (name, slug, email, subject, bio, photo_url, city, default_price_mad,
              session_minutes, language, auto_accept, charge_no_show, onboarded_at)
  on teachers to app_teacher;
create policy teacher_self_select on teachers for select to app_teacher
  using (id = app.current_teacher_id());
create policy teacher_self_update on teachers for update to app_teacher
  using (id = app.current_teacher_id()) with check (id = app.current_teacher_id());

grant select, insert, update, delete on
  availability_rules, students, packages, student_packages, recurring_rules, sessions, payments, notifications
  to app_teacher;
grant select, insert on messages to app_teacher;

create policy own_rows on availability_rules for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on students for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on packages for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on student_packages for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on recurring_rules for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on sessions for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on payments for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_rows on notifications for all to app_teacher
  using (teacher_id = app.current_teacher_id()) with check (teacher_id = app.current_teacher_id());
create policy own_select on messages for select to app_teacher
  using (teacher_id = app.current_teacher_id());
create policy own_insert on messages for insert to app_teacher
  with check (teacher_id = app.current_teacher_id());

-- Supabase exposes tables through its REST API to the anon/authenticated roles.
-- Hissa never uses that API; with RLS on and no policy for those roles, they see nothing.
