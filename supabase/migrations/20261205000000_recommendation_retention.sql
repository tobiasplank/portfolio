-- Retention for recommendations, as promised in the privacy policy:
--   * rejected recommendations are deleted (the admin panel deletes on reject;
--     this also catches any row left with status 'rejected'),
--   * recommendations that were never reviewed are deleted after 90 days,
--   * invites (they hold the recipient's name) are deleted once their
--     recommendation is gone, or 90 days after they expired or were revoked
--     unused.
-- Runs daily via pg_cron (preloaded in the Supabase Postgres image).

create extension if not exists pg_cron;

create or replace function private.purge_recommendation_data()
returns table (recommendations_deleted bigint, invites_deleted bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_recommendations bigint;
    v_invites bigint;
begin
    delete from public.recommendations
    where status = 'rejected'
       or (status = 'pending' and created_at < now() - interval '90 days');
    get diagnostics v_recommendations = row_count;

    delete from public.recommendation_invites i
    where not exists (select 1 from public.recommendations r where r.invite_id = i.id)
      and (
            -- used, but its recommendation was deleted (rejected or withdrawn)
            i.used_at is not null
            -- never used, and expired or revoked more than 90 days ago
         or coalesce(i.revoked_at, i.expires_at) < now() - interval '90 days'
      );
    get diagnostics v_invites = row_count;

    return query select v_recommendations, v_invites;
end;
$$;

revoke all on function private.purge_recommendation_data() from public, anon, authenticated;

-- Idempotent: re-scheduling a job with the same name replaces it.
select cron.schedule(
    'purge-recommendation-data',
    '17 3 * * *',
    'select private.purge_recommendation_data()'
);
