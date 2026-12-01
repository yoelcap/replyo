-- ============================================================================
-- 0007_ai_global_limit.sql — global daily cap on AI generations
--
-- claim_ai_generation() gains p_global_daily_limit: the maximum number of AI
-- generations per rolling 24 h across ALL non-demo accounts combined (the app
-- passes AI_GLOBAL_DAILY_LIMIT, default 200). It bounds the worst-case
-- Anthropic spend even if many accounts are created to get around the
-- per-user limits. The demo keeps its own shared limit and is not counted.
--
-- Rollout: backwards compatible. The new parameter has a default (NULL = not
-- enforced), so the currently deployed code (5 named arguments) keeps working
-- after this migration. Apply it BEFORE deploying the code that passes the
-- sixth argument.
-- ============================================================================

-- Counting non-demo rows of the last 24 h on every claim needs this.
create index if not exists idx_ai_generations_nondemo_created
  on public.ai_generations (created_at desc) where not is_demo;

-- The signature changes, so drop the old function instead of leaving an
-- ambiguous overload behind.
drop function if exists public.claim_ai_generation(uuid, uuid, integer, integer, integer);

create function public.claim_ai_generation(
  p_user_id            uuid,
  p_business_id        uuid,
  p_demo_daily_limit   integer default 20,
  p_user_minute_limit  integer default null,
  p_user_daily_limit   integer default null,
  p_global_daily_limit integer default null
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_is_demo boolean;
begin
  select is_demo into v_is_demo from public.businesses where id = p_business_id;
  if v_is_demo is null then
    raise exception 'claim_ai_generation: unknown business %', p_business_id;
  end if;

  -- Serialise concurrent claims so two requests cannot both pass a count
  -- check. Non-demo claims share one lock because of the global limit; a
  -- claim only holds it for a few index lookups.
  if v_is_demo then
    perform pg_advisory_xact_lock(hashtext('ai_generations:demo'));
  else
    perform pg_advisory_xact_lock(hashtext('ai_generations:global'));
  end if;

  if v_is_demo and p_demo_daily_limit is not null and (
    select count(*) from public.ai_generations
    where is_demo and created_at > now() - interval '24 hours'
  ) >= p_demo_daily_limit then
    return 'demo_daily_limit';
  end if;

  if p_user_minute_limit is not null and (
    select count(*) from public.ai_generations
    where user_id = p_user_id and created_at > now() - interval '1 minute'
  ) >= p_user_minute_limit then
    return 'user_minute_limit';
  end if;

  if p_user_daily_limit is not null and (
    select count(*) from public.ai_generations
    where user_id = p_user_id and created_at > now() - interval '24 hours'
  ) >= p_user_daily_limit then
    return 'user_daily_limit';
  end if;

  if not v_is_demo and p_global_daily_limit is not null and (
    select count(*) from public.ai_generations
    where not is_demo and created_at > now() - interval '24 hours'
  ) >= p_global_daily_limit then
    return 'global_daily_limit';
  end if;

  insert into public.ai_generations (user_id, business_id, is_demo)
  values (p_user_id, p_business_id, v_is_demo);
  return 'ok';
end;
$$;

revoke execute on function public.claim_ai_generation(uuid, uuid, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_ai_generation(uuid, uuid, integer, integer, integer, integer)
  to service_role;
