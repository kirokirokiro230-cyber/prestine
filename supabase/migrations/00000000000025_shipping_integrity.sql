-- 25: shipping integrity.
--
-- Three problems found in the audit, all in how a courier booking is recorded and followed.
--
-- 1. NOTHING STOPPED TWO FORWARD SHIPMENTS FOR ONE ORDER.
--    `shipping_info` only had a plain index on `order_id`. `shipping-service.ts` says "the
--    unique constraint on `shipping_info.order_id` is the backstop", and there was no such
--    constraint. Three paths can manifest an order (the Cashfree webhook, the confirmation
--    page's reconcile, and the admin "create shipment" button), and each did
--    "check, book with Delhivery, insert". Two of them landing together book two waybills
--    and take two debits from the Delhivery wallet, and the database accepted both rows.
--
-- 2. A SHIPMENT COULD FALL OUT OF THE TRACKING SWEEP BEFORE ITS ORDER WAS UPDATED.
--    `shipments_awaiting_tracking` selects `delivered_at is null`. The sweep writes
--    `delivered_at` first and only then moves the order to `delivered` (and marks COD cash
--    collected). If anything failed in between, the shipment was never polled again, so the
--    order stayed `processing` for ever, the customer got no delivery email, the returns
--    window never opened, and a COD order was never recorded as paid.
--
-- 3. THE SWEEP'S QUEUE COULD STARVE.
--    It ordered by `updated_at`, which is only bumped when Delhivery returns the shipment.
--    A waybill Delhivery does not know (a staging AWB, a cancelled one) never moved from the
--    front of the queue, and enough of them would fill every sweep and block the rest.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. One forward shipment per order
-- ---------------------------------------------------------------------------
--
-- Partial, because an order legitimately has more than one shipment over its life: a
-- return books a reverse pickup, and a rejected return can be followed by another.
--
-- If this fails with "could not create unique index", some order already has two forward
-- shipments. Find them with:
--
--   select order_id, count(*) from shipping_info
--   where shipment_type = 'forward' group by order_id having count(*) > 1;
--
-- and cancel the extra waybill with Delhivery before deleting its row here. The live
-- project had none when this was written.

create unique index if not exists shipping_info_one_forward_per_order_idx
  on shipping_info (order_id)
  where shipment_type = 'forward';

-- ---------------------------------------------------------------------------
-- 2 and 3. A queue the sweep can always make progress through
-- ---------------------------------------------------------------------------

alter table shipping_info
  add column if not exists last_polled_at timestamptz;

comment on column shipping_info.last_polled_at is
  'When the tracking sweep last asked Delhivery about this waybill, whether or not Delhivery answered. Orders the sweep queue; see migration 25.';

-- Stamped for every waybill in a batch before the courier is asked, so a waybill the courier
-- does not recognise, or a batch that fails, still moves to the back of the queue.
create or replace function touch_shipments_polled(p_waybills text[])
returns void
language sql
security definer
set search_path = public
as $$
  update shipping_info
  set last_polled_at = now()
  where waybill = any (p_waybills);
$$;

-- Which shipments the sweep should look at.
--
-- Two kinds:
--
--   a) In flight: not delivered, and not in a state the courier will not move again.
--
--   b) Delivered, but the order never caught up. `delivered_at` is written before the order
--      is advanced, so a failure in between leaves the shipment finished and the order not.
--      Selecting these again lets the next sweep finish the job. It covers a forward
--      shipment whose order is still processing or shipped, and a delivered COD order whose
--      cash was never recorded as collected. Returning parcels (RTO) are left out: an order
--      must never be reported delivered for those.
--
-- Oldest poll first, never-polled first of all.
create or replace function shipments_awaiting_tracking(
  p_limit integer default 100,
  p_stale_minutes integer default 0
)
returns setof shipping_info
language sql
security definer
set search_path = public
as $$
  select s.*
  from shipping_info s
  left join orders o on o.id = s.order_id
  where (
      (
        s.delivered_at is null
        -- Terminal states Delhivery will not move again. Matched loosely because the
        -- status text is the courier's, not ours.
        and coalesce(lower(s.status), '') not like '%rto delivered%'
        and coalesce(lower(s.status), '') not like '%canceled%'
        and coalesce(lower(s.status), '') not like '%cancelled%'
      )
      or (
        s.delivered_at is not null
        and s.shipment_type = 'forward'
        and coalesce(lower(s.status), '') not like '%rto%'
        and (
          o.status in ('processing', 'shipped')
          or (
            o.status = 'delivered'
            and o.payment_method = 'cod'
            and o.payment_status <> 'paid'
          )
        )
      )
    )
    and coalesce(s.last_polled_at, 'epoch'::timestamptz)
        < now() - make_interval(mins => p_stale_minutes)
  order by coalesce(s.last_polled_at, 'epoch'::timestamptz) asc, s.created_at asc
  limit p_limit;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
--
-- Migration 15 revokes execute from anon/authenticated on every function that exists when
-- it runs and on future ones by default; stated again here so these two do not depend on
-- that default.

revoke execute on function touch_shipments_polled(text[]) from public, anon, authenticated;
revoke execute on function shipments_awaiting_tracking(integer, integer) from public, anon, authenticated;

grant execute on function touch_shipments_polled(text[]) to service_role;
grant execute on function shipments_awaiting_tracking(integer, integer) to service_role;
