-- 27: the audit log can be added to, and nothing else.
--
-- The application kept the newest 500 audit rows and deleted the rest on every write
-- (src/server/audit.ts, until this change). An audit trail that trims itself can be erased by
-- anyone able to generate entries: a few hundred failed sign-ins or uploads pushed out the
-- history of whatever was done just before them. The code no longer deletes anything.
--
-- This migration makes the DATABASE refuse to change a row once written, so that remains
-- true whatever the application, a future change, or a script with the service-role key
-- does. The service role bypasses row-level security, so a trigger is the control that
-- still applies to it.
--
-- Rows are removed only through `prune_audit_log`, by age, and never younger than ninety
-- days. That is how the table is kept from growing for ever without handing anyone a way to
-- delete last week's entries.
--
-- Safe to run more than once.

create or replace function audit_log_append_only()
returns trigger
language plpgsql
as $$
begin
  -- The one door: `prune_audit_log` sets this for the length of its own transaction.
  if tg_op = 'DELETE' and current_setting('prestine.audit_prune', true) = 'on' then
    return old;
  end if;

  raise exception 'audit_log is append-only (% refused)', tg_op
    using errcode = '42501';
end;
$$;

drop trigger if exists audit_log_no_change on audit_log;
create trigger audit_log_no_change
  before update or delete on audit_log
  for each row execute function audit_log_append_only();

drop trigger if exists audit_log_no_truncate on audit_log;
create trigger audit_log_no_truncate
  before truncate on audit_log
  for each statement execute function audit_log_append_only();

-- ---------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------
--
-- Not scheduled by anything: run it by hand when the table is large enough to matter, e.g.
--
--   select prune_audit_log(interval '2 years');
--
-- Returns how many rows it removed. Refuses anything under ninety days, so a typo or a
-- hurried call cannot wipe recent history.

create or replace function prune_audit_log(p_older_than interval default interval '2 years')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_removed integer;
begin
  if p_older_than < interval '90 days' then
    raise exception 'prune_audit_log will not remove entries younger than 90 days';
  end if;

  -- Transaction-local, so it cannot outlive this call.
  perform set_config('prestine.audit_prune', 'on', true);

  delete from audit_log where at < now() - p_older_than;
  get diagnostics v_removed = row_count;

  perform set_config('prestine.audit_prune', 'off', true);

  return v_removed;
end;
$$;

revoke execute on function audit_log_append_only() from public, anon, authenticated;
revoke execute on function prune_audit_log(interval) from public, anon, authenticated;

grant execute on function prune_audit_log(interval) to service_role;
