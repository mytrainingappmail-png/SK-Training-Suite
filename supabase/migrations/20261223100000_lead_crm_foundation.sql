-- Lead CRM, phase 1: premium add-on (off until the owner switches it on for a company).
--
-- Security rules, enforced here and not only on screen:
--   * company admins (and CRM admins) see every lead of their company; anyone else sees their own leads and those of
--     the people who report to them (employees.reporting_manager);
--   * no table has an insert / update / delete policy: every change goes through a function below that checks who is asking;
--   * a lead is never deleted - an admin can only archive it, and history and notes can only be added to.

insert into app_modules (key, label, description, category, is_addon, default_enabled, display_order)
values ('crm', 'Lead CRM', 'Sales leads, pipeline and follow-ups - premium add-on.', 'Add-ons', true, false, 140)
on conflict (key) do nothing;

-- ── Tables ────────────────────────────────────────────────────────────────
create table if not exists public.crm_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  crm_role text not null default 'member' check (crm_role in ('admin', 'member')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, employee_id)
);

create table if not exists public.crm_settings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  team_leader_can_reassign boolean not null default false,
  country_code text not null default '91', -- put in front of 10-digit numbers for WhatsApp links
  last_lead_no bigint not null default 0
);

create table if not exists public.crm_stages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  colour text not null default '#64748B',
  sort int not null default 0,
  outcome text not null default 'open' check (outcome in ('open', 'won', 'lost', 'dropped')),
  active boolean not null default true,
  unique (company_id, name)
);

create table if not exists public.crm_options (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('source', 'property_type', 'configuration', 'timeline', 'buyer_type', 'category', 'possession', 'funding')),
  label text not null,
  sort int not null default 0,
  active boolean not null default true,
  unique (company_id, kind, label)
);

create table if not exists public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lead_no text not null,
  name text not null,
  mobile text not null,
  mobile_key text not null,
  alt_mobile text,
  email text,
  city text,
  location text,
  source text,
  campaign text,
  project text,
  property_type text,
  configuration text,
  budget_min numeric check (budget_min >= 0),
  budget_max numeric check (budget_max >= 0),
  preferred_location text,
  timeline text,
  buyer_type text,
  category text,
  possession text,
  funding text,
  decision_maker text,
  remarks text,
  stage_id uuid not null references public.crm_stages(id),
  stage_changed_at timestamptz not null default now(),
  owner_id uuid references public.employees(id) on delete set null,
  assigned_at timestamptz,
  next_follow_up_at timestamptz,
  archived_at timestamptz,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, lead_no)
);
-- one live lead per mobile number in a company
create unique index if not exists crm_leads_mobile_live on public.crm_leads (company_id, mobile_key) where archived_at is null;
create index if not exists crm_leads_owner on public.crm_leads (company_id, owner_id);
create index if not exists crm_leads_stage on public.crm_leads (company_id, stage_id);
create index if not exists crm_leads_created on public.crm_leads (company_id, created_at desc);
create index if not exists crm_leads_follow_up on public.crm_leads (company_id, next_follow_up_at) where archived_at is null;

create table if not exists public.crm_lead_history (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  at timestamptz not null default now(),
  by_id uuid references public.employees(id) on delete set null,
  action text not null,
  from_value text,
  to_value text,
  note text
);
create index if not exists crm_lead_history_lead on public.crm_lead_history (lead_id, at desc);

create table if not exists public.crm_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  author_id uuid references public.employees(id) on delete set null,
  kind text not null default 'general' check (kind in ('general', 'conversation', 'meeting', 'site_visit', 'negotiation', 'tl_remark', 'admin_remark')),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists crm_notes_lead on public.crm_notes (lead_id, created_at desc);

create table if not exists public.crm_import_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  file_name text not null,
  uploaded_by uuid references public.employees(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  total int not null default 0,
  added int not null default 0,
  duplicates int not null default 0,
  invalid int not null default 0,
  assigned int not null default 0
);

-- every row that did not become a lead is kept, with the reason
create table if not exists public.crm_import_rows (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  batch_id uuid not null references public.crm_import_batches(id) on delete cascade,
  row_no int not null,
  status text not null check (status in ('duplicate', 'invalid')),
  reason text not null,
  data jsonb not null
);
create index if not exists crm_import_rows_batch on public.crm_import_rows (batch_id, row_no);

-- ── Who is asking ─────────────────────────────────────────────────────────
create or replace function public.crm_employee_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from employees where auth_user_id = auth.uid() and coalesce(active, true) limit 1;
$$;

-- 'admin', 'member', or null (no CRM for this person, or the company does not have it)
create or replace function public.crm_role() returns text
language sql stable security definer set search_path = public as $$
  select case
    when crm_employee_id() is null or not current_company_module_enabled(current_employee_company_id(), 'crm') then null
    when current_employee_is_company_admin() then 'admin'
    else (select crm_role from crm_members where employee_id = crm_employee_id() and company_id = current_employee_company_id() and active)
  end;
$$;

create or replace function public.crm_company() returns uuid
language sql stable security definer set search_path = public as $$
  select case when crm_role() is not null then current_employee_company_id() end;
$$;

-- me and everyone who reports to me, directly or through others
create or replace function public.crm_team_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  with recursive team(id, depth) as (
    select crm_employee_id(), 0
    union
    select e.id, t.depth + 1 from employees e join team t on e.reporting_manager = t.id
    where e.company_id = current_employee_company_id() and t.depth < 10
  )
  select coalesce(array_agg(distinct id) filter (where id is not null), '{}') from team;
$$;

create or replace function public.crm_leads_people() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where reporting_manager = crm_employee_id() and company_id = current_employee_company_id() and coalesce(active, true));
$$;

-- ── Reading rules ─────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['crm_members', 'crm_settings', 'crm_stages', 'crm_options', 'crm_leads', 'crm_lead_history', 'crm_notes', 'crm_import_batches', 'crm_import_rows'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
  end loop;
end $$;

create policy crm_members_select on public.crm_members for select to authenticated using (company_id = (select crm_company()));
create policy crm_settings_select on public.crm_settings for select to authenticated using (company_id = (select crm_company()));
create policy crm_stages_select on public.crm_stages for select to authenticated using (company_id = (select crm_company()));
create policy crm_options_select on public.crm_options for select to authenticated using (company_id = (select crm_company()));
create policy crm_leads_select on public.crm_leads for select to authenticated
  using (company_id = (select crm_company()) and ((select crm_role()) = 'admin' or owner_id = any ((select crm_team_ids())::uuid[])));
-- history and notes follow the lead: the inner query is itself limited by the rule above
create policy crm_lead_history_select on public.crm_lead_history for select to authenticated
  using (company_id = (select crm_company()) and exists (select 1 from crm_leads l where l.id = lead_id));
create policy crm_notes_select on public.crm_notes for select to authenticated
  using (company_id = (select crm_company()) and exists (select 1 from crm_leads l where l.id = lead_id));
create policy crm_import_batches_select on public.crm_import_batches for select to authenticated
  using (company_id = (select crm_company()) and (select crm_role()) = 'admin');
create policy crm_import_rows_select on public.crm_import_rows for select to authenticated
  using (company_id = (select crm_company()) and (select crm_role()) = 'admin');

-- ── Internal helpers (not callable from the app) ──────────────────────────
create or replace function public.crm_mobile_key(p text) returns text
language sql immutable as $$
  select case when length(d) between 7 and 15 then right(d, 10) end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

create or replace function public._crm_require_admin() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if crm_role() is distinct from 'admin' then raise exception 'Only a CRM admin can do this.'; end if;
  return current_employee_company_id();
end $$;

-- the lead, if the person asking may work on it
create or replace function public._crm_my_lead(p_lead uuid) returns public.crm_leads
language plpgsql stable security definer set search_path = public as $$
declare l crm_leads;
begin
  select * into l from crm_leads
  where id = p_lead and company_id = crm_company() and (crm_role() = 'admin' or owner_id = any (crm_team_ids()));
  if not found then raise exception 'This lead is not available to you.'; end if;
  return l;
end $$;

create or replace function public._crm_history(p_lead public.crm_leads, p_action text, p_from text default null, p_to text default null, p_note text default null)
returns void language sql security definer set search_path = public as $$
  insert into crm_lead_history (company_id, lead_id, by_id, action, from_value, to_value, note)
  values ((p_lead).company_id, (p_lead).id, crm_employee_id(), p_action, p_from, p_to, nullif(trim(coalesce(p_note, '')), ''));
$$;

create or replace function public._crm_person(p_employee uuid) returns text
language sql stable security definer set search_path = public as $$
  select trim(first_name || ' ' || coalesce(last_name, '')) from employees where id = p_employee;
$$;

-- active employee of this company who has the CRM
create or replace function public._crm_assignable(p_company uuid, p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from employees e
    where e.id = p_employee and e.company_id = p_company and coalesce(e.active, true)
      and (exists (select 1 from crm_members m where m.employee_id = e.id and m.company_id = p_company and m.active)
        or exists (select 1 from employee_roles er join roles r on r.id = er.role_id and r.company_id = p_company
                   where er.employee_id = e.id and er.active and r.role_code = 'SUPER_ADMIN'))
  );
$$;

-- starting stages and dropdown values; the company edits them afterwards
create or replace function public._crm_seed(p_company uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into crm_settings (company_id) values (p_company) on conflict (company_id) do nothing;
  if not exists (select 1 from crm_stages where company_id = p_company) then
    insert into crm_stages (company_id, name, colour, sort, outcome)
    select p_company, s.name, s.colour, s.sort, s.outcome from (values
      ('New Lead', '#2563EB', 10, 'open'), ('Contact Attempted', '#0EA5E9', 20, 'open'), ('Connected', '#06B6D4', 30, 'open'),
      ('Qualified', '#14B8A6', 40, 'open'), ('Follow-up', '#F59E0B', 50, 'open'), ('F2F Meeting Scheduled', '#8B5CF6', 60, 'open'),
      ('VC Scheduled', '#7C3AED', 70, 'open'), ('Site Visit Scheduled', '#A855F7', 80, 'open'), ('Site Visit Completed', '#9333EA', 90, 'open'),
      ('Revisit Scheduled', '#C026D3', 100, 'open'), ('Revisit Completed', '#A21CAF', 110, 'open'), ('Negotiation', '#EA580C', 120, 'open'),
      ('Booking in Progress', '#65A30D', 130, 'open'), ('Closed Won', '#16A34A', 140, 'won'), ('Closed Lost', '#DC2626', 150, 'lost'),
      ('Not Interested', '#64748B', 160, 'dropped'), ('Invalid Lead', '#94A3B8', 170, 'dropped')
    ) as s(name, colour, sort, outcome);
  end if;
  if not exists (select 1 from crm_options where company_id = p_company) then
    insert into crm_options (company_id, kind, label, sort)
    select p_company, k.kind, v.label, (v.n * 10)::int
    from (values
      ('source', array['Website', 'Facebook', 'Google', 'Walk-in', 'Referral', 'Channel Partner', 'Property Portal', 'Cold Call']),
      ('property_type', array['Apartment', 'Villa', 'Plot', 'Shop', 'Office']),
      ('configuration', array['1 BHK', '2 BHK', '3 BHK', '4 BHK+']),
      ('timeline', array['Immediately', '1-3 months', '3-6 months', '6+ months']),
      ('buyer_type', array['End User', 'Investor']),
      ('category', array['Residential', 'Commercial']),
      ('possession', array['Ready to Move', 'Under Construction']),
      ('funding', array['Self-Funding', 'Loan'])
    ) as k(kind, labels)
    cross join lateral unnest(k.labels) with ordinality as v(label, n);
  end if;
end $$;

-- ── What the app calls ────────────────────────────────────────────────────
create or replace function public.get_crm_access() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_role text := crm_role();
begin
  if v_role is null then return jsonb_build_object('role', null); end if;
  perform _crm_seed(current_employee_company_id());
  return jsonb_build_object(
    'role', v_role,
    'employee_id', crm_employee_id(),
    'company_id', current_employee_company_id(),
    'is_company_admin', current_employee_is_company_admin(),
    'has_team', crm_leads_people());
end $$;

-- names for dropdowns: an admin gets every active employee, others get their own team
create or replace function public.list_crm_people()
returns table (id uuid, name text, code text, crm_role text, is_company_admin boolean, manager_name text, branch_name text)
language sql stable security definer set search_path = public as $$
  select e.id, trim(e.first_name || ' ' || coalesce(e.last_name, '')), e.employee_code::text,
         case when a.yes then 'admin' else m.crm_role end, coalesce(a.yes, false),
         (select trim(x.first_name || ' ' || coalesce(x.last_name, '')) from employees x where x.id = e.reporting_manager and x.company_id = e.company_id),
         (select br.branch_name::text from branches br where br.id = e.branch_id)
  from employees e
  left join crm_members m on m.employee_id = e.id and m.company_id = e.company_id and m.active
  left join lateral (
    select true as yes from employee_roles er join roles r on r.id = er.role_id and r.company_id = e.company_id
    where er.employee_id = e.id and er.active and r.role_code = 'SUPER_ADMIN' limit 1) a on true
  where crm_role() is not null and e.company_id = current_employee_company_id() and coalesce(e.active, true)
    and (crm_role() = 'admin' or e.id = any (crm_team_ids()))
  order by 2;
$$;

create or replace function public.get_crm_stage_counts(p_owners uuid[] default null)
returns table (stage_id uuid, leads bigint)
language sql stable security invoker set search_path = public as $$
  select stage_id, count(*) from crm_leads
  where archived_at is null and (p_owners is null or owner_id = any (p_owners))
  group by stage_id;
$$;

create or replace function public.crm_save_member(p_employee uuid, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := _crm_require_admin();
begin
  if not exists (select 1 from employees where id = p_employee and company_id = v_company) then raise exception 'Employee not found.'; end if;
  if (p_role = 'admin' or exists (select 1 from crm_members where company_id = v_company and employee_id = p_employee and crm_role = 'admin'))
     and not current_employee_is_company_admin() then
    raise exception 'Only a company admin can give or remove CRM admin rights.';
  end if;
  insert into crm_members (company_id, employee_id, crm_role, active) values (v_company, p_employee, p_role, p_active)
  on conflict (company_id, employee_id) do update set crm_role = excluded.crm_role, active = excluded.active;
end $$;

create or replace function public.crm_save_settings(p_team_leader_can_reassign boolean, p_country_code text) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := _crm_require_admin();
begin
  if coalesce(p_country_code, '') !~ '^\d{1,4}$' then raise exception 'Enter the country code as digits, for example 91.'; end if;
  perform _crm_seed(v_company);
  update crm_settings set team_leader_can_reassign = p_team_leader_can_reassign, country_code = p_country_code where company_id = v_company;
end $$;

create or replace function public.crm_save_stage(p_id uuid, p_name text, p_colour text, p_sort int, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := _crm_require_admin();
begin
  if nullif(trim(p_name), '') is null then raise exception 'Enter a stage name.'; end if;
  if p_colour !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Choose a colour.'; end if;
  if p_id is null then
    insert into crm_stages (company_id, name, colour, sort, active) values (v_company, trim(p_name), p_colour, p_sort, p_active);
  else
    if not p_active and exists (select 1 from crm_leads where stage_id = p_id and archived_at is null) then
      raise exception 'Move the leads out of this stage before hiding it.';
    end if;
    if not p_active and exists (select 1 from crm_stages s where s.id = p_id and s.sort = (select min(sort) from crm_stages where company_id = v_company and active and outcome = 'open')) then
      raise exception 'New leads start in the first stage, so it cannot be hidden.';
    end if;
    update crm_stages set name = trim(p_name), colour = p_colour, sort = p_sort, active = p_active where id = p_id and company_id = v_company;
  end if;
exception when unique_violation then raise exception 'A stage with this name already exists.';
end $$;

create or replace function public.crm_save_option(p_id uuid, p_kind text, p_label text, p_sort int, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := _crm_require_admin();
begin
  if nullif(trim(p_label), '') is null then raise exception 'Enter a value.'; end if;
  if p_id is null then
    insert into crm_options (company_id, kind, label, sort, active) values (v_company, p_kind, trim(p_label), p_sort, p_active);
  else
    update crm_options set label = trim(p_label), sort = p_sort, active = p_active where id = p_id and company_id = v_company;
  end if;
exception when unique_violation then raise exception 'This value is already in the list.';
end $$;

-- the next lead number and the stage a new lead starts in
create or replace function public._crm_insert_lead(p_company uuid, p jsonb) returns public.crm_leads
language plpgsql security definer set search_path = public as $$
declare l crm_leads; v_no bigint; v_stage uuid;
begin
  update crm_settings set last_lead_no = last_lead_no + 1 where company_id = p_company returning last_lead_no into v_no;
  select id into v_stage from crm_stages where company_id = p_company and active and outcome = 'open' order by sort, name limit 1;
  if v_stage is null then raise exception 'Add at least one open stage in CRM settings.'; end if;
  insert into crm_leads (company_id, lead_no, name, mobile, mobile_key, alt_mobile, email, city, location, source, campaign, project,
    property_type, configuration, budget_min, budget_max, preferred_location, timeline, buyer_type, category, possession, funding,
    decision_maker, remarks, stage_id, created_by)
  values (p_company, 'L-' || lpad(v_no::text, 6, '0'), trim(p->>'name'), trim(p->>'mobile'), crm_mobile_key(p->>'mobile'),
    nullif(trim(p->>'alt_mobile'), ''), nullif(trim(p->>'email'), ''), nullif(trim(p->>'city'), ''), nullif(trim(p->>'location'), ''),
    nullif(trim(p->>'source'), ''), nullif(trim(p->>'campaign'), ''), nullif(trim(p->>'project'), ''),
    nullif(trim(p->>'property_type'), ''), nullif(trim(p->>'configuration'), ''),
    nullif(trim(p->>'budget_min'), '')::numeric, nullif(trim(p->>'budget_max'), '')::numeric,
    nullif(trim(p->>'preferred_location'), ''), nullif(trim(p->>'timeline'), ''), nullif(trim(p->>'buyer_type'), ''),
    nullif(trim(p->>'category'), ''), nullif(trim(p->>'possession'), ''), nullif(trim(p->>'funding'), ''),
    nullif(trim(p->>'decision_maker'), ''), nullif(trim(p->>'remarks'), ''), v_stage, crm_employee_id())
  returning * into l;
  perform _crm_history(l, 'created');
  return l;
end $$;

create or replace function public.crm_save_lead(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := crm_company();
  old_row crm_leads; l crm_leads; v_taken text; v_key text; v_changed text;
begin
  if v_company is null then raise exception 'You do not have access to the CRM.'; end if;
  if p_id is null then
    perform _crm_require_admin();
  else
    old_row := _crm_my_lead(p_id);
  end if;
  if (p_id is null or p ? 'name') and nullif(trim(p->>'name'), '') is null then raise exception 'Enter the customer name.'; end if;
  if p_id is null or p ? 'mobile' then
    v_key := crm_mobile_key(p->>'mobile');
    if v_key is null then raise exception 'Enter a valid mobile number.'; end if;
    select lead_no into v_taken from crm_leads where company_id = v_company and mobile_key = v_key and archived_at is null and id is distinct from p_id;
    if v_taken is not null then raise exception 'This mobile number is already on lead %.', v_taken; end if;
  end if;

  if p_id is null then
    perform _crm_seed(v_company);
    l := _crm_insert_lead(v_company, p);
    return l.id;
  end if;

  update crm_leads set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    mobile = case when p ? 'mobile' then trim(p->>'mobile') else mobile end,
    mobile_key = case when p ? 'mobile' then v_key else mobile_key end,
    alt_mobile = case when p ? 'alt_mobile' then nullif(trim(p->>'alt_mobile'), '') else alt_mobile end,
    email = case when p ? 'email' then nullif(trim(p->>'email'), '') else email end,
    city = case when p ? 'city' then nullif(trim(p->>'city'), '') else city end,
    location = case when p ? 'location' then nullif(trim(p->>'location'), '') else location end,
    source = case when p ? 'source' then nullif(trim(p->>'source'), '') else source end,
    campaign = case when p ? 'campaign' then nullif(trim(p->>'campaign'), '') else campaign end,
    project = case when p ? 'project' then nullif(trim(p->>'project'), '') else project end,
    property_type = case when p ? 'property_type' then nullif(trim(p->>'property_type'), '') else property_type end,
    configuration = case when p ? 'configuration' then nullif(trim(p->>'configuration'), '') else configuration end,
    budget_min = case when p ? 'budget_min' then nullif(trim(p->>'budget_min'), '')::numeric else budget_min end,
    budget_max = case when p ? 'budget_max' then nullif(trim(p->>'budget_max'), '')::numeric else budget_max end,
    preferred_location = case when p ? 'preferred_location' then nullif(trim(p->>'preferred_location'), '') else preferred_location end,
    timeline = case when p ? 'timeline' then nullif(trim(p->>'timeline'), '') else timeline end,
    buyer_type = case when p ? 'buyer_type' then nullif(trim(p->>'buyer_type'), '') else buyer_type end,
    category = case when p ? 'category' then nullif(trim(p->>'category'), '') else category end,
    possession = case when p ? 'possession' then nullif(trim(p->>'possession'), '') else possession end,
    funding = case when p ? 'funding' then nullif(trim(p->>'funding'), '') else funding end,
    decision_maker = case when p ? 'decision_maker' then nullif(trim(p->>'decision_maker'), '') else decision_maker end,
    remarks = case when p ? 'remarks' then nullif(trim(p->>'remarks'), '') else remarks end,
    updated_at = now()
  where id = p_id returning * into l;

  select string_agg(replace(n.key, '_', ' '), ', ' order by n.key) into v_changed
  from jsonb_each(to_jsonb(l)) n
  where n.key not in ('updated_at', 'mobile_key') and n.value is distinct from to_jsonb(old_row) -> n.key;
  if v_changed is not null then perform _crm_history(l, 'edited', null, v_changed); end if;
  return l.id;
end $$;

-- several people: the leads are shared out in turn. No people: the leads go back to "unassigned" (admin only).
create or replace function public.crm_assign_leads(p_leads uuid[], p_employees uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := crm_company();
  v_admin boolean := crm_role() = 'admin';
  v_team uuid[] := crm_team_ids();
  l crm_leads; v_to uuid; v_i int := 0; v_done int := 0; e uuid;
  v_n int := coalesce(array_length(p_employees, 1), 0);
begin
  if v_company is null then raise exception 'You do not have access to the CRM.'; end if;
  if not v_admin then
    if not (crm_leads_people() and coalesce((select team_leader_can_reassign from crm_settings where company_id = v_company), false)) then
      raise exception 'You are not allowed to reassign leads.';
    end if;
    if v_n = 0 or not p_employees <@ v_team then raise exception 'You can assign only within your own team.'; end if;
  end if;
  foreach e in array coalesce(p_employees, '{}') loop
    if not _crm_assignable(v_company, e) then raise exception '% does not have CRM access.', coalesce(_crm_person(e), 'This person'); end if;
  end loop;
  for l in select * from crm_leads where id = any (p_leads) and company_id = v_company and archived_at is null
             and (v_admin or owner_id = any (v_team)) order by lead_no for update loop
    v_to := case when v_n = 0 then null else p_employees[(v_i % v_n) + 1] end;
    v_i := v_i + 1;
    if v_to is distinct from l.owner_id then
      update crm_leads set owner_id = v_to, assigned_at = case when v_to is null then null else now() end, updated_at = now() where id = l.id;
      perform _crm_history(l, 'assigned', coalesce(_crm_person(l.owner_id), 'Unassigned'), coalesce(_crm_person(v_to), 'Unassigned'));
      v_done := v_done + 1;
    end if;
  end loop;
  return v_done;
end $$;

create or replace function public.crm_set_stage(p_lead uuid, p_stage uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead); s crm_stages; v_from text;
begin
  if l.archived_at is not null then raise exception 'This lead is archived.'; end if;
  select * into s from crm_stages where id = p_stage and company_id = l.company_id and active;
  if not found then raise exception 'Stage not found.'; end if;
  if s.id = l.stage_id then return; end if;
  -- the team leader approval step comes later; until then only an admin can lose or reopen a lost lead
  if (s.outcome = 'lost' or exists (select 1 from crm_stages where id = l.stage_id and outcome = 'lost')) and crm_role() <> 'admin' then
    raise exception 'Only a CRM admin can move a lead into or out of this stage.';
  end if;
  if s.outcome in ('lost', 'dropped') and nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'Write the reason first.'; end if;
  select name into v_from from crm_stages where id = l.stage_id;
  update crm_leads set stage_id = s.id, stage_changed_at = now(), updated_at = now() where id = l.id;
  perform _crm_history(l, 'stage', v_from, s.name, p_note);
end $$;

create or replace function public.crm_add_note(p_lead uuid, p_kind text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead);
begin
  if nullif(trim(coalesce(p_body, '')), '') is null then raise exception 'Write the note first.'; end if;
  if p_kind = 'admin_remark' and crm_role() <> 'admin' then raise exception 'Only an admin can add an admin remark.'; end if;
  if p_kind = 'tl_remark' and crm_role() <> 'admin' and not (l.owner_id is distinct from crm_employee_id() and crm_leads_people()) then
    raise exception 'Only the team leader can add a team leader remark.';
  end if;
  insert into crm_notes (company_id, lead_id, author_id, kind, body) values (l.company_id, l.id, crm_employee_id(), p_kind, trim(p_body));
end $$;

create or replace function public.crm_set_follow_up(p_lead uuid, p_at timestamptz, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead);
begin
  if l.archived_at is not null then raise exception 'This lead is archived.'; end if;
  update crm_leads set next_follow_up_at = p_at, updated_at = now() where id = l.id;
  perform _crm_history(l, 'follow_up', null, case when p_at is null then 'Cleared' else to_char(p_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') end, p_note);
end $$;

create or replace function public.crm_archive_lead(p_lead uuid, p_archive boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads;
begin
  perform _crm_require_admin();
  l := _crm_my_lead(p_lead);
  if p_archive and nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'Write the reason first.'; end if;
  update crm_leads set archived_at = case when p_archive then now() end, updated_at = now() where id = l.id;
  perform _crm_history(l, case when p_archive then 'archived' else 'restored' end, null, null, p_reason);
exception when unique_violation then raise exception 'Another live lead already has this mobile number.';
end $$;

-- a big file arrives in parts (p_batch = the upload the part belongs to), so each call stays quick and progress can be shown
create or replace function public.crm_import_leads(p_file_name text, p_rows jsonb, p_employees uuid[] default '{}', p_batch uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := _crm_require_admin();
  b crm_import_batches; r jsonb; v_no int; v_key text; v_taken text; v_clean jsonb; v_extra text; k text; l crm_leads;
  v_added int := 0; v_dup int := 0; v_bad int := 0; v_assigned int := 0; v_to uuid; e uuid;
  v_n int := coalesce(array_length(p_employees, 1), 0);
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Send at most 1000 rows in one part.'; end if;
  foreach e in array coalesce(p_employees, '{}') loop
    if not _crm_assignable(v_company, e) then raise exception '% does not have CRM access.', coalesce(_crm_person(e), 'This person'); end if;
  end loop;
  perform _crm_seed(v_company);
  if p_batch is null then
    insert into crm_import_batches (company_id, file_name, uploaded_by)
    values (v_company, left(coalesce(p_file_name, 'upload'), 200), crm_employee_id()) returning * into b;
  else
    select * into b from crm_import_batches where id = p_batch and company_id = v_company and uploaded_by = crm_employee_id() for update;
    if not found then raise exception 'This upload was not found.'; end if;
  end if;
  v_no := b.total + 1; -- row 1 of the file is the heading row

  for r in select * from jsonb_array_elements(p_rows) loop
    v_no := v_no + 1;
    v_key := crm_mobile_key(r->>'mobile');
    if nullif(trim(r->>'name'), '') is null or v_key is null then
      v_bad := v_bad + 1;
      insert into crm_import_rows (company_id, batch_id, row_no, status, reason, data)
      values (v_company, b.id, v_no, 'invalid', case when nullif(trim(r->>'name'), '') is null then 'Name is missing' else 'Mobile number is missing or not valid' end, r);
      continue;
    end if;
    select lead_no into v_taken from crm_leads where company_id = v_company and mobile_key = v_key and archived_at is null;
    if v_taken is not null then
      v_dup := v_dup + 1;
      insert into crm_import_rows (company_id, batch_id, row_no, status, reason, data)
      values (v_company, b.id, v_no, 'duplicate', 'Same mobile number as lead ' || v_taken, r);
      continue;
    end if;
    -- a budget written in words is kept in the remarks instead of losing the row
    v_clean := r;
    foreach k in array array['budget_min', 'budget_max'] loop
      v_extra := nullif(trim(v_clean->>k), '');
      if v_extra is not null and replace(v_extra, ',', '') ~ '^\d+(\.\d+)?$' then
        v_clean := jsonb_set(v_clean, array[k], to_jsonb(replace(v_extra, ',', '')));
      elsif v_extra is not null then
        v_clean := (v_clean - k) || jsonb_build_object('remarks', concat_ws(' | ', nullif(trim(v_clean->>'remarks'), ''), 'Budget: ' || v_extra));
      end if;
    end loop;
    l := _crm_insert_lead(v_company, v_clean);
    v_added := v_added + 1;
    if v_n > 0 then
      v_to := p_employees[((b.added + v_added - 1) % v_n) + 1]; -- the turn carries on from the earlier parts
      update crm_leads set owner_id = v_to, assigned_at = now() where id = l.id;
      perform _crm_history(l, 'assigned', 'Unassigned', _crm_person(v_to));
      v_assigned := v_assigned + 1;
    end if;
  end loop;

  update crm_import_batches set total = total + jsonb_array_length(p_rows), added = added + v_added, duplicates = duplicates + v_dup,
    invalid = invalid + v_bad, assigned = assigned + v_assigned where id = b.id returning * into b;
  return jsonb_build_object('batch_id', b.id, 'total', b.total, 'added', b.added, 'duplicates', b.duplicates, 'invalid', b.invalid, 'assigned', b.assigned);
end $$;

-- ── Who may call what ─────────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'crm\_%' or p.proname like '\_crm\_%' or p.proname in ('get_crm_access', 'list_crm_people', 'get_crm_stage_counts'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not like '\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

-- who was given CRM access, and by whom, goes into the permanent audit trail
drop trigger if exists trg_audit_row_change on public.crm_members;
create trigger trg_audit_row_change after insert or update or delete on public.crm_members for each row execute function public.audit_row_change();
drop trigger if exists trg_audit_row_change on public.crm_settings;
create trigger trg_audit_row_change after update of team_leader_can_reassign, country_code on public.crm_settings for each row execute function public.audit_row_change();
