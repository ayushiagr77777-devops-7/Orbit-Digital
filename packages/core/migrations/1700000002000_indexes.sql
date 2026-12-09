-- Up Migration
CREATE INDEX products_category_idx   ON products (category) WHERE NOT is_test_product;
CREATE INDEX orders_created_at_idx   ON orders (created_at DESC);
CREATE INDEX orders_email_idx        ON orders (email_normalised);
CREATE INDEX order_lines_product_idx ON order_lines (product_id);
CREATE INDEX stock_events_created_idx ON stock_events (created_at DESC);
CREATE INDEX stock_events_product_idx ON stock_events (product_id, created_at DESC);

-- Down Migration
DROP INDEX stock_events_product_idx;
DROP INDEX stock_events_created_idx;
DROP INDEX order_lines_product_idx;
DROP INDEX orders_email_idx;
DROP INDEX orders_created_at_idx;
DROP INDEX products_category_idx;
