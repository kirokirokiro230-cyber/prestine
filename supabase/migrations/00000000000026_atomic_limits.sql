-- 26: make the abuse limits atomic.
--
-- Every limiter in the app worked as "read how many, decide, then record". Two requests that
-- arrive together both read the same count, both decide they are under the limit, and both
-- go ahead. A script that fires a few hundred requests at once therefore gets a few hundred
-- attempts through a limit meant to allow five. This matters most in two places:
--
--   * Sign-in and SMS sending. A burst of parallel requests gets through the lockout and
--     through the per-number SMS cap, and each extra SMS is one this shop pays for.
--
-- Fixed by making the decision and the record ONE step the database serialises. (The
-- password-reset code guess limit needed no new SQL: it now uses the existing atomic
-- increment_verification_attempts before checking the code instead of after.)
--
-- Safe to run more than once. Run it BEFORE deploying the matching code; the old code keeps
-- working against it because nothing existing is changed.

-- ---------------------------------------------------------------------------
-- Reserve an attempt on a rate-limit key
-- ---------------------------------------------------------------------------
--
-- Returns the hits already in the window (so the caller can apply its own limit and work
-- out how long the lock has left), and records this attempt, in one call. A per-key
-- advisory lock makes concurrent callers take turns: the second sees the first's hit.
--
-- The attempt is recorded even when the caller is over the limit, so a bot that keeps
-- hammering keeps its own lock alive, which is how the sliding window was always meant to
-- behave (see src/lib/login-throttle.ts).
--
-- The caller clears the key after a success (`clear_rate_limit_hits`, unchanged), so a
-- legitimate sign-in does not leave the account one mistake from a lockout.

create or replace function reserve_rate_limit_hit(
  p_key text,
  p_window_seconds integer
)
returns setof timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := lower(p_key);
begin
  perform pg_advisory_xact_lock(hashtext('rate-limit:' || v_key));

  return query
    select at
    from rate_limit_hits
    where key = v_key
      and at >= now() - make_interval(secs => p_window_seconds)
    order by at;

  insert into rate_limit_hits (key, at) values (v_key, now());

  -- Same housekeeping as record_rate_limit_hit: this key's expired rows, plus a bounded
  -- sweep of anything else that has aged out.
  delete from rate_limit_hits
  where key = v_key
    and at < now() - make_interval(secs => p_window_seconds);

  delete from rate_limit_hits
  where id in (
    select id from rate_limit_hits
    where at < now() - make_interval(secs => p_window_seconds)
    limit 500
  );

  return;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function reserve_rate_limit_hit(text, integer) from public, anon, authenticated;

grant execute on function reserve_rate_limit_hit(text, integer) to service_role;
