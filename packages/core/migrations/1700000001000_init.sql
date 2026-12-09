-- Up Migration
-- Expand and contract rule: migrations only ADD things in a release. Drops and
-- renames happen in a later release, after no running code uses the old shape.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE sales (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  is_active   boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sales_window_valid CHECK (ends_at > starts_at)
);
-- Only one sale can be the active one.
CREATE UNIQUE INDEX one_active_sale ON sales (is_active) WHERE is_active;

CREATE TABLE products (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                 text     NOT NULL UNIQUE,
  name                text     NOT NULL,
  category            text     NOT NULL CHECK (category IN
    ('SMARTPHONES','LAPTOPS','TVS','AUDIO','GAMING','WEARABLES','SMART_HOME','ACCESSORIES')),
  description         text     NOT NULL,
  highlights          text[]   NOT NULL CHECK (array_length(highlights, 1) BETWEEN 1 AND 8),
  image_key           text     NOT NULL,
  mrp_paise           integer  NOT NULL CHECK (mrp_paise > 0),
  sale_price_paise    integer  NOT NULL CHECK (sale_price_paise > 0),
  -- The last line of defence against overselling: the database itself refuses
  -- a negative stock value, even if application code has a bug.
  stock               integer  NOT NULL CHECK (stock >= 0),
  starting_stock      integer  NOT NULL CHECK (starting_stock >= 0),
  low_stock_threshold integer  NOT NULL CHECK (low_stock_threshold >= 0),
  max_per_customer    smallint NOT NULL CHECK (max_per_customer BETWEEN 1 AND 10),
  is_doorbuster       boolean  NOT NULL DEFAULT false,
  -- Hidden product used by deployment smoke tests. Never shown or reported.
  is_test_product     boolean  NOT NULL DEFAULT false,
  first_sold_out_at   timestamptz,
  sort_rank           integer  NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sale_price_not_above_mrp CHECK (sale_price_paise <= mrp_paise)
);

CREATE TABLE orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id             uuid   NOT NULL REFERENCES sales(id),
  email               text   NOT NULL,
  email_normalised    text   NOT NULL,
  -- Duplicate-order protection: a repeated key can never create a second order.
  idempotency_key     text   NOT NULL UNIQUE,
  total_paise         bigint NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  total_savings_paise bigint NOT NULL DEFAULT 0 CHECK (total_savings_paise >= 0),
  is_test_order       boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE order_lines (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          uuid    NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id        uuid    NOT NULL REFERENCES products(id),
  quantity          integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  unit_price_paise  integer NOT NULL CHECK (unit_price_paise >= 0),
  mrp_paise_at_sale integer NOT NULL CHECK (mrp_paise_at_sale >= 0),
  UNIQUE (order_id, product_id)
);

-- How many units each customer has bought of each product in a sale.
-- Lets the per-customer limit be one atomic upsert instead of a slow SUM.
CREATE TABLE customer_product_totals (
  sale_id          uuid    NOT NULL REFERENCES sales(id),
  email_normalised text    NOT NULL,
  product_id       uuid    NOT NULL REFERENCES products(id),
  units            integer NOT NULL CHECK (units >= 0),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sale_id, email_normalised, product_id)
);

-- Audit trail of every stock change.
CREATE TABLE stock_events (
  id          bigserial PRIMARY KEY,
  product_id  uuid    NOT NULL REFERENCES products(id),
  type        text    NOT NULL CHECK (type IN ('SALE','RESTOCK','ADJUSTMENT')),
  change      integer NOT NULL CHECK (change <> 0),
  stock_after integer NOT NULL,
  order_id    uuid REFERENCES orders(id) ON DELETE SET NULL,
  actor       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Down Migration
DROP TABLE stock_events;
DROP TABLE customer_product_totals;
DROP TABLE order_lines;
DROP TABLE orders;
DROP TABLE products;
DROP TABLE sales;
