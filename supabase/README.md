# Supabase — PRESTINE database

This is a from-scratch schema. No data from any previous store or database is
carried over — every table starts empty except the small amount of starter
content (taxonomy, promo codes, email copy, hero banners, settings) a fresh
install needs so the admin panel and storefront are not blank on first run.

## What's here

```
supabase/
├── config.toml
└── migrations/
    ├── 00000000000001_schema.sql        tables, enums, indexes, constraints
    ├── 00000000000002_rls.sql           row level security policies
    ├── 00000000000003_functions.sql     transactional RPCs (order creation,
    │                                    status transitions, slug renames,
    │                                    race-safe review submission)
    ├── 00000000000004_seed.sql          starter taxonomy/promo/email/banner data
    ├── 00000000000005_demo_products.sql four demo products with real photography,
    │                                    so the storefront isn't empty on first run
    └── 00000000000006 … 00000000000028  payments, shipping, tracking, rate limits, refunds,
                                          first-order discount, size guides, and the
                                          security hardening in 14, 15, 24, 26, 27 and 28
```

Run them in that order — the CLI does this automatically by filename. Each is written to be
safe to run twice. Migrations 24 onward were each added to close a specific problem and say so
in their header comment; read that before changing them.

## Running the migrations

Nothing here has been run against your project. You run it:

```bash
# One-time: log in and link this folder to your Supabase project.
npx supabase login
npx supabase link --project-ref <your-project-ref>

# Push every migration in supabase/migrations/ to the linked project.
npx supabase db push
```

Or, if you'd rather not install the CLI: open your project's SQL Editor in the
Supabase dashboard and paste each file's contents in, in filename order.

`<your-project-ref>` is the subdomain in `SUPABASE_URL` —
`https://<project-ref>.supabase.co`.

## After running the migrations

1. Create the storage bucket the app uploads product/banner images to. It
   must be named exactly what `SUPABASE_STORAGE_BUCKET` in `.env.local` says
   (`product-images` by default) and must be **public** — product photos are
   public, and making the bucket private would mean signing every URL, which
   breaks CDN caching and `next/image` for no security benefit.

   Dashboard → Storage → New bucket → name it, tick "Public bucket".

2. Start the app (`npm run dev`) and open `/admin/setup` to create the first
   owner account, exactly as before. Nothing about that flow changes — it now
   writes to the `admins` table instead of `data/store.json`.

3. `00000000000005_demo_products.sql` seeds four sample products (an overcoat,
   a cashmere crew, a pair of jeans, a belt) with real photography hosted on
   Unsplash, so the storefront and admin panel are not empty the first time
   you open them. This is demo content, not a fixture anything depends on —
   edit or delete any of it from Admin → Products whenever real products are
   ready to replace it.

## Design notes worth knowing before you touch this

- **RLS is a backstop, not the access control.** The app's server code always
  uses the service role key, which bypasses RLS. The actual authorization
  boundary is `requireAdmin` / `requirePermission` in `src/server/session.ts`,
  checked on every admin page and every mutation. The policies exist so that if
  the anon key is ever used for a direct read, it sees only what a storefront
  visitor should: active products (and only their storefront columns, since
  migration 24 withholds `cost_price`, `sku` and `weight_grams`), live banners,
  settings, categories and non-hidden collections. Promo codes and customer
  reviews are service-role only (migration 24). `npm run check:db-exposure`
  tests all of this against the live project using the real anon key.

- **Rate limiting lives in Postgres.** `rate_limit_hits` (migration 10) holds one row
  per attempt, and `reserve_rate_limit_hit` (migration 26) checks and records an attempt in
  one step under a per-key lock, so parallel requests cannot all slip under a limit. The
  in-process map in `src/server/login-attempts.ts` is only the fallback for local
  development and tests, where there is no database.

- **The audit log is append-only** (migration 27). A trigger refuses to update, delete or
  truncate a row. Old rows are removed only by `prune_audit_log(interval)`, which will not
  touch anything younger than 90 days.

- **No inventory columns exist anywhere**, on purpose — matching
  `ProductSize`'s own comment in the original `types.ts`: this shop does not
  track stock, every size is always purchasable, and fulfilment is manual.
  Don't add a stock/quantity column to `product_sizes` without re-reading why
  `place-order.test.ts` asserted the opposite of what you'd expect (five
  concurrent orders for one piece must all succeed).

- **Money is `integer` (minor units) everywhere**, never `numeric` or
  `float8`. `tax_rate` is the one fractional column in the whole schema
  (`numeric(6,4)`, e.g. `0.0800` for 8%) because it's a rate, not an amount.

- **`orders.ship_*` columns are flattened, not `jsonb`.** The admin order
  search (`queryOrders`) filters and searches on the shipping address today,
  which is far more natural as indexed columns than as jsonb path queries. The
  five legacy `Address` fields (`ship_first_name`, `ship_last_name`,
  `ship_line2`, `ship_postal_code`, `ship_country`) stay nullable exactly like
  they were optional in `types.ts` — nothing writes them anymore, but historical
  orders may still read them once real order data exists.
