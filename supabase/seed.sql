-- Local development data. Loaded by `supabase db reset` (never on the hosted project).
-- For real content run scripts/migrate-mongo-to-supabase.mjs against the local stack.

insert into public.profile (first_name, last_name, country, location, job_title, hobbies, learning, translations)
values (
    'Max', 'Mustermann', 'Germany', 'Munich', 'Software Developer',
    array['Photography', 'Board games'],
    array['Rust'],
    '{"de": {"job_title": "Softwareentwickler", "hobbies": ["Fotografie", "Brettspiele"]}}'
);

insert into public.contact (mail, github)
values ('dev@example.com', 'https://github.com/example');

insert into public.experience (title, company, start, "end", employment_type, description, skills, translations)
values
    ('Software Developer', 'Example GmbH', '2024-01', null, 'Full-time',
     'Building web applications.', array['TypeScript', 'Astro', 'PostgreSQL'],
     '{"de": {"title": "Softwareentwickler", "employment_type": "Vollzeit", "description": "Entwicklung von Webanwendungen."}}'),
    ('Working Student', 'Sample AG', '2021-10', '2023-12', 'Part-time',
     'Internal tooling.', array['Python'],
     '{"de": {"title": "Werkstudent", "employment_type": "Teilzeit", "description": "Interne Tools."}}');

-- Fixed dev invite (never expires), so the form can be tested right away:
--   http://localhost:4321/en/recommend/deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef
-- After submitting once it is used; `pnpm dlx supabase db reset` restores it.
insert into public.recommendation_invites (token_hash, recipient_name, note)
values (
    private.hash_token('deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef'),
    'Erika Musterfrau',
    'local dev invite'
);

-- One approved example so the About page shows the section.
insert into public.recommendation_invites (id, token_hash, recipient_name, used_at)
values ('00000000-0000-4000-8000-000000000001', private.hash_token('seed-used'), 'John Doe', now());

insert into public.recommendations (invite_id, author_name, author_title, author_company, relationship, body, locale, consent_at, status, reviewed_at)
values (
    '00000000-0000-4000-8000-000000000001', 'John Doe', 'Team Lead', 'Example GmbH',
    'Max''s team lead for two years',
    'Max is a reliable developer who cares about quality and communicates clearly. I would happily work with him again.',
    'en', now(), 'approved', now()
);
