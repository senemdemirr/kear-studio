CREATE TABLE IF NOT EXISTS products (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shopier_id text UNIQUE,
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text NOT NULL DEFAULT '',
  shopier_url text,
  price numeric(14, 2) CHECK (price >= 0),
  discounted_price numeric(14, 2) CHECK (discounted_price >= 0),
  currency text CHECK (currency ~ '^[A-Z]{3}$'),
  stock_quantity integer CHECK (stock_quantity >= 0),
  stock_status text CHECK (stock_status IN ('inStock', 'outOfStock')),
  media jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(media) = 'array')
);

CREATE TABLE IF NOT EXISTS categories (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_key text NOT NULL UNIQUE,
  title text NOT NULL CHECK (btrim(title) <> '')
);

CREATE TABLE IF NOT EXISTS product_categories (
  product_id bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  category_id bigint NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'local' CHECK (source IN ('local', 'shopier')),
  PRIMARY KEY (product_id, category_id)
);

CREATE INDEX IF NOT EXISTS product_categories_category_id_idx
  ON product_categories (category_id, product_id);

CREATE TABLE IF NOT EXISTS product_variants (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  shopier_key text,
  sku text UNIQUE,
  selections jsonb NOT NULL CHECK (
    jsonb_typeof(selections) = 'object' AND selections <> '{}'::jsonb
  ),
  price numeric(14, 2) CHECK (price >= 0),
  currency text CHECK (currency ~ '^[A-Z]{3}$'),
  stock_quantity integer CHECK (stock_quantity >= 0),
  stock_status text CHECK (stock_status IN ('inStock', 'outOfStock')),
  media jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(media) = 'array'),
  UNIQUE (product_id, shopier_key)
);

CREATE INDEX IF NOT EXISTS product_variants_product_id_idx
  ON product_variants (product_id) WHERE shopier_key IS NULL;
