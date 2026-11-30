-- 28: an order whose payment failed still holds the first-order discount.
--
-- Migration 21 treated a claim as dead once its order's payment was marked `failed`, so a
-- customer whose card was declined could place a fresh order and still get the discount.
-- That was reasonable while "failed" meant the payment had genuinely ended. It no longer
-- does:
--
--   * An order is marked `failed` as soon as the customer comes back from Cashfree without
--     having paid (cancelled, backed out, closed the tab). The payment can still be made.
--   * A failed order can still be paid. Its Cashfree session may still be open, and "Try
--     payment again" opens a new one. `mark_order_paid` accepts a failed order.
--
-- So the sequence "order A takes the discount, A fails, order B takes the discount, A is
-- then paid, B is paid" gave one customer the discount twice. Nothing in the discount claim
-- stopped it, because A's claim stopped counting the moment A was marked failed.
--
-- The fix is the rule that already applies to a pending order: it holds the discount until
-- it is paid, cancelled, or a day old. A failed order is exactly that, an unpaid order the
-- customer can still finish, so it now holds the claim the same way. Checkout then tells
-- the customer which of their own orders to finish paying or cancel (it only ever names an
-- order that is theirs), instead of letting them start a second one.
--
-- The matching application change is in `resumePayment`: an order older than a day can no
-- longer be paid, which is when this claim stops counting.
--
-- Safe to run more than once. Only the function body changes; its grants are kept.

create or replace function first_order_discount_status(
  p_keys text[],
  p_order_id text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim record;
begin
  if p_keys is null or cardinality(p_keys) = 0 then
    return 'used';
  end if;

  select c.order_id, o.id as order_exists, o.payment_method, o.payment_status
  into v_claim
  from first_order_claims c
  left join orders o on o.id = c.order_id
  where c.keys && p_keys
    and c.order_id is distinct from p_order_id
    and (
      -- Claimed, and the order was never recorded: live for ten minutes while the
      -- checkout that made it finishes.
      (o.id is null and c.created_at > now() - interval '10 minutes')
      or (
        o.id is not null
        and o.status <> 'cancelled'
        -- A failed payment is NOT a reason to release the claim any more (see above).
        and not (
          o.payment_method = 'prepaid'
          and o.payment_status in ('pending', 'failed')
          and o.placed_at < now() - interval '24 hours'
        )
      )
    )
  order by c.created_at
  limit 1;

  if found then
    -- Unpaid prepaid: the customer can still finish paying it, or cancel it. Say which
    -- order, so the page can tell them.
    if v_claim.order_exists is not null
       and v_claim.payment_method = 'prepaid'
       and v_claim.payment_status in ('pending', 'failed') then
      return 'held:' || v_claim.order_id;
    end if;

    return 'used';
  end if;

  if exists (
    select 1
    from orders o
    where o.id is distinct from p_order_id
      and o.status <> 'cancelled'
      and (o.payment_status = 'paid' or o.payment_method = 'cod')
      and (
        ('c:' || o.customer_id) = any (p_keys)
        or ('e:' || canonical_email(o.email)) = any (p_keys)
        or ('p:' || right(regexp_replace(coalesce(o.ship_phone, ''), '\D', '', 'g'), 10)) = any (p_keys)
      )
  ) then
    return 'returning';
  end if;

  return 'available';
end;
$$;
