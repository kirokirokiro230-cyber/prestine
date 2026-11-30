-- 24: stop the public anon key reading data the storefront does not publish.
--
-- Found by querying the live project with the anon key (the one Supabase treats as public):
--
--   GET /rest/v1/products?select=cost_price,sku,weight_grams   -> 200, real values
--   GET /rest/v1/promo_codes                                    -> 200, every code
--
-- Migration 2 published "active products" and "promo codes" with row-level policies, which
-- filter ROWS and say nothing about COLUMNS. So `cost_price` (the merchant's margin, which
-- the schema comment says is "never exposed to the storefront") came back with every row,
-- and the promo policy was `using (true)`, so a private or influencer code was one request
-- away. Migration 15 removed anon access from the sensitive tables but left these two out
-- because they were meant to be public.
--
-- The application never uses the anon key: every read goes through the service role in
-- `src/server/supabase.ts`. So tightening this changes nothing the shop does. It only
-- narrows what a stranger holding the anon key can reach.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- products: column-level access
-- ---------------------------------------------------------------------------
--
-- Grants SELECT only on the columns a shopper-facing product needs. The list is built from
-- the live table rather than written out, for two reasons: migrations 22 and 23 add
-- columns, and a hard-coded list would fail on a database that has not run them; and a
-- column added later is then NOT visible to anon until someone grants it on purpose, which
-- is the safe default.
--
-- Withheld: cost_price (margin), sku (internal stock reference), weight_grams (shipping).
--
-- The "active products are publicly readable" policy stays and still filters rows. The
-- policies on colours, sizes, collection tags and pairings look up products.id and
-- products.status, both of which remain granted, so they keep working.

do $$
declare
  visible text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into visible
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'products'
    and column_name not in ('cost_price', 'sku', 'weight_grams');

  execute 'revoke all on table public.products from anon, authenticated';
  execute format(
    'grant select (%s) on table public.products to anon, authenticated',
    visible
  );
end
$$;

-- ---------------------------------------------------------------------------
-- promo_codes: service role only
-- ---------------------------------------------------------------------------
--
-- The cart quotes a code in the browser from rules the server hands the page, and checkout
-- re-validates it against the database, so nothing needs the anon key to read this table.
-- Dropping the policy and the privilege makes "no access" the default, the same two
-- controls migration 15 applies to the other private tables.

drop policy if exists "promo codes are publicly readable" on promo_codes;

revoke all on table promo_codes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- submitted_reviews: service role only
-- ---------------------------------------------------------------------------
--
-- Customer reviews are read through the server, which merges and filters them. The row
-- policy happens to be refused today only because it looks into `hidden_reviews`, which
-- anon cannot read. That is an accident of another table's grants, and the rows carry
-- `customer_id` and `order_id`, the order reference being half of the claim ticket used
-- to look up an order. Remove the privilege so it does not depend on the accident.

drop policy if exists "non-hidden reviews are publicly readable" on submitted_reviews;

revoke all on table submitted_reviews from anon, authenticated;
