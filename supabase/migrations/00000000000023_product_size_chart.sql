-- PRESTINE — per-product size chart
--
-- The size guide drawer shows a table of measurements by size. Until now that table was
-- built into the code, one for tops and one for trousers, so every product of a kind shared
-- the same numbers. A jacket and a T-shirt do not.
--
-- `products.size_chart` holds a product's own table. Null means "use the built-in chart for
-- the size system", so every existing product is unchanged and nothing has to be filled in
-- for the catalogue that exists today.
--
-- ## Shape
--
--   { "columns": ["Chest", "Length"],
--     "rows":    [ { "size": "S", "values": [38, 27] }, ... ] }
--
-- Values are inches, one per column, in column order. Centimetres are worked out when shown,
-- the same as the built-in charts, so the two units cannot disagree.
--
-- A jsonb column rather than two more tables: the chart is read and written whole, always
-- with its product, and never queried by cell. The application validates the contents
-- (src/lib/size-chart.ts); the database only insists that it is an object.

alter table products
  add column if not exists size_chart jsonb
  check (size_chart is null or jsonb_typeof(size_chart) = 'object');

comment on column products.size_chart is
  'This product''s own size chart (columns + rows of inch measurements). Null = the built-in chart for the size system. See migration 23.';
