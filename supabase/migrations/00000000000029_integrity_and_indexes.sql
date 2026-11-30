-- 29: two small integrity fixes and the missing foreign-key indexes.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- The last-owner guard did not hold under concurrency
-- ---------------------------------------------------------------------------
--
-- `guard_last_owner` (migration 3) refuses a change that would leave no active owner. Its
-- header says the trigger makes that true "regardless of how many processes are writing at
-- once". It does not: it counts the OTHER owners with a plain SELECT. Two transactions that
-- each demote or disable a different owner of a two-owner shop both count one remaining
-- owner, both succeed, and the shop is left with none, which locks everyone out of Settings
-- and Staff for good.
--
-- A transaction-level advisory lock serialises the count. Whichever transaction gets the
-- lock second counts after the first has committed (a new statement takes a new snapshot),
-- sees the owner already gone, and is refused.
--
-- The body is migration 3's, with the lock taken only on the path that actually needs the
-- count, so ordinary admin edits do not queue behind it.

create or replace function guard_last_owner()
returns trigger
language plpgsql
as $$
declare
  v_remaining_owners integer;
begin
  -- Only fires on a change that could reduce the active-owner count: a delete, a role
  -- change away from 'owner', or setting disabled = true.
  if tg_op = 'DELETE' then
    if old.role <> 'owner' or old.disabled then
      return old;
    end if;
  else
    if old.role <> 'owner' or old.disabled then
      -- This row was never an active owner, so it cannot be the one being protected.
      return new;
    end if;
    if new.role = 'owner' and not new.disabled then
      -- Still an active owner after the update; nothing is being removed.
      return new;
    end if;
  end if;

  -- Take turns with any other transaction removing an owner. See the header.
  perform pg_advisory_xact_lock(hashtext('admins:last-owner'));

  select count(*) into v_remaining_owners
  from admins
  where role = 'owner' and disabled = false and id <> old.id;

  if v_remaining_owners = 0 then
    raise exception 'There must always be at least one active owner.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Foreign keys with no index
-- ---------------------------------------------------------------------------
--
-- Postgres does not index the referencing side of a foreign key. Without one, deleting or
-- updating the parent row scans the whole child table, and any lookup by that column does
-- too. These are small today and get slower as orders accumulate.
--
-- Each is created only if the table and column exist, so this runs on a database that has
-- not had every earlier migration.

do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('product_pairings',      'paired_with_id'),
      ('submitted_reviews',     'customer_id'),
      ('submitted_reviews',     'order_id'),
      ('order_refunds',         'return_id'),
      ('returns',               'shipping_info_id'),
      ('admin_notifications',   'order_id')
    ) as t(tbl, col)
  loop
    if exists (
      select 1
      from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = spec.tbl
        and c.column_name = spec.col
    ) then
      execute format(
        'create index if not exists %I on public.%I (%I)',
        spec.tbl || '_' || spec.col || '_idx',
        spec.tbl,
        spec.col
      );
    end if;
  end loop;
end
$$;
