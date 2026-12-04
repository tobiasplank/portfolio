-- Portfolio content (formerly MongoDB) and invite-only recommendations.
--
-- Security model:
--   * The website only uses the anon/publishable key, server-side.
--   * anon may READ profile, experience, contact and APPROVED recommendations.
--   * anon may NOT read or write invites or write recommendations directly.
--     Submitting goes through public.submit_recommendation(), which checks the
--     invite token (stored only as a SHA-256 hash) and marks it as used.
--   * Invites are created in the SQL editor via private.create_recommendation_invite().

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Portfolio content
-- ---------------------------------------------------------------------------

create table public.profile (
    id              smallint primary key default 1 check (id = 1),
    first_name      text not null,
    last_name       text not null,
    nicknames       text[],
    country         text,
    location        text,
    birthdate       text,
    grade           text,
    job_title       text,
    volunteer_work  text[],
    hobbies         text[],
    learning        text[],
    translations    jsonb not null default '{}'::jsonb,
    updated_at      timestamptz not null default now()
);

create table public.experience (
    id                uuid primary key default gen_random_uuid(),
    grade             text,
    title             text,
    company           text not null,
    logo              text,
    badge             text,
    description       text,
    location_city     text,
    location_country  text,
    location_type     text,
    employment_type   text,
    start             text not null,
    "end"             text,
    projects          text[],
    certifications    text[],
    skills            text[],
    translations      jsonb not null default '{}'::jsonb,
    updated_at        timestamptz not null default now()
);

create index experience_start_idx on public.experience (start desc);

create table public.contact (
    id          smallint primary key default 1 check (id = 1),
    address     text,
    phone       text,
    mail        text,
    vcall       text,
    linkedin    text,
    github      text,
    discord     text,
    mastodon    text,
    updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Recommendations
-- ---------------------------------------------------------------------------

create table public.recommendation_invites (
    id              uuid primary key default gen_random_uuid(),
    token_hash      text not null unique,
    recipient_name  text not null,
    note            text,
    expires_at      timestamptz,
    used_at         timestamptz,
    revoked_at      timestamptz,
    created_at      timestamptz not null default now()
);

create type public.recommendation_status as enum ('pending', 'approved', 'rejected');

create table public.recommendations (
    id              uuid primary key default gen_random_uuid(),
    invite_id       uuid not null unique references public.recommendation_invites (id) on delete restrict,
    author_name     text not null check (char_length(author_name) between 1 and 120),
    author_title    text check (char_length(author_title) <= 120),
    author_company  text check (char_length(author_company) <= 120),
    relationship    text check (char_length(relationship) <= 200),
    body            text not null check (char_length(body) between 20 and 4000),
    locale          text not null default 'en' check (locale in ('en', 'de')),
    consent_at      timestamptz not null,
    status          public.recommendation_status not null default 'pending',
    reviewed_at     timestamptz,
    created_at      timestamptz not null default now()
);

create index recommendations_status_created_idx
    on public.recommendations (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profile                enable row level security;
alter table public.experience             enable row level security;
alter table public.contact                enable row level security;
alter table public.recommendation_invites enable row level security;
alter table public.recommendations        enable row level security;

-- Defense in depth: anon/authenticated only get SELECT on the public tables,
-- and nothing at all on invites.
revoke all on public.profile, public.experience, public.contact,
              public.recommendations, public.recommendation_invites
    from anon, authenticated;

grant select on public.profile, public.experience, public.contact
    to anon, authenticated;

-- Only non-sensitive columns of recommendations are readable.
grant select (id, author_name, author_title, author_company, relationship, body, locale, created_at)
    on public.recommendations to anon, authenticated;

create policy "profile is public"
    on public.profile for select to anon, authenticated using (true);

create policy "experience is public"
    on public.experience for select to anon, authenticated using (true);

create policy "contact is public"
    on public.contact for select to anon, authenticated using (true);

create policy "approved recommendations are public"
    on public.recommendations for select to anon, authenticated
    using (status = 'approved');

-- recommendation_invites: RLS on, no policies => no access via the API.

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

create or replace function private.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
    select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Returns the recipient name if the token is valid, otherwise no row.
create or replace function public.get_recommendation_invite(p_token text)
returns table (recipient_name text)
language sql
stable
security definer
set search_path = ''
as $$
    select i.recipient_name
    from public.recommendation_invites i
    where i.token_hash = private.hash_token(p_token)
      and i.used_at is null
      and i.revoked_at is null
      and (i.expires_at is null or i.expires_at > now());
$$;

create or replace function public.submit_recommendation(
    p_token           text,
    p_author_name     text,
    p_author_title    text,
    p_author_company  text,
    p_relationship    text,
    p_body            text,
    p_locale          text,
    p_consent         boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_invite_id uuid;
begin
    if p_consent is not true then
        raise exception 'consent_required' using errcode = 'P0001';
    end if;

    select i.id into v_invite_id
    from public.recommendation_invites i
    where i.token_hash = private.hash_token(p_token)
      and i.used_at is null
      and i.revoked_at is null
      and (i.expires_at is null or i.expires_at > now())
    for update;

    if v_invite_id is null then
        raise exception 'invalid_invite' using errcode = 'P0001';
    end if;

    insert into public.recommendations (
        invite_id, author_name, author_title, author_company,
        relationship, body, locale, consent_at
    ) values (
        v_invite_id,
        btrim(p_author_name),
        nullif(btrim(p_author_title), ''),
        nullif(btrim(p_author_company), ''),
        nullif(btrim(p_relationship), ''),
        btrim(p_body),
        coalesce(p_locale, 'en'),
        now()
    );

    update public.recommendation_invites
    set used_at = now()
    where id = v_invite_id;
end;
$$;

-- Run in the SQL editor:
--   select * from private.create_recommendation_invite('Jane Doe', interval '30 days');
-- Returns the plain token once; only its hash is stored.
create or replace function private.create_recommendation_invite(
    p_recipient_name text,
    p_valid_for      interval default interval '30 days',
    p_note           text default null
)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
    v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
    return query
    insert into public.recommendation_invites (token_hash, recipient_name, note, expires_at)
    values (
        private.hash_token(v_token),
        p_recipient_name,
        p_note,
        case when p_valid_for is null then null else now() + p_valid_for end
    )
    returning id, v_token, recommendation_invites.expires_at;
end;
$$;

revoke all on function public.get_recommendation_invite(text) from public;
revoke all on function public.submit_recommendation(text, text, text, text, text, text, text, boolean) from public;
grant execute on function public.get_recommendation_invite(text) to anon, authenticated;
grant execute on function public.submit_recommendation(text, text, text, text, text, text, text, boolean) to anon, authenticated;

revoke all on function private.hash_token(text) from public, anon, authenticated;
revoke all on function private.create_recommendation_invite(text, interval, text) from public, anon, authenticated;
