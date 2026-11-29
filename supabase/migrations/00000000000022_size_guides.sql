-- PRESTINE — size guides
--
-- A size guide is a named picture the merchant uploads in Admin → Size guides: "T-shirt",
-- "Shirt", "Jacket", each with its own "how to measure" or size-chart image. A product picks
-- one when it is created or edited, and the shopper sees that picture in the size guide
-- drawer on the product page.
--
-- ## One table, one nullable column
--
-- `size_guides` holds the picture. `products.size_guide_id` points at it. A product with no
-- guide (the column is null) keeps showing the built-in chart, so nothing changes for the
-- catalogue that exists today and nobody has to assign a guide to every product at once.
--
-- ## Deleting a guide
--
-- `on delete set null`: the products that used it fall back to the built-in chart rather
-- than the delete being refused or, worse, cascading into the products.
--
-- ## Access
--
-- Service role only, as for style looks (migration 17). The storefront reads guides through
-- the server. RLS is enabled AND the table privileges are removed, because RLS alone is one
-- control and migration 14 existed because it is easy to forget on a new table.

create table if not exists size_guides (
  id text primary key,

  -- What the merchant calls it, and what the product form lists: "T-shirt", "Jacket".
  name text not null check (char_length(name) between 1 and 60),

  -- An uploaded image (Supabase Storage URL) or an absolute https URL. The application
  -- validates the shape; the column only insists that there is one.
  image_url text not null check (char_length(image_url) between 1 and 2000),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Two guides called "Shirt" and "shirt" would be indistinguishable in the product form's
-- dropdown, so the database refuses the second.
create unique index if not exists size_guides_name_key on size_guides (lower(name));

alter table products
  add column if not exists size_guide_id text references size_guides (id) on delete set null;

-- Serves "which products use this guide?" and keeps the `on delete set null` cheap.
create index if not exists products_size_guide_idx
  on products (size_guide_id)
  where size_guide_id is not null;

alter table size_guides enable row level security;

revoke all on table size_guides from anon, authenticated;

comment on table size_guides is
  'Named size-guide pictures, chosen per product. Service-role only. See migration 22.';
comment on column products.size_guide_id is
  'The size guide shown on the product page. Null = the built-in chart for the size system.';
