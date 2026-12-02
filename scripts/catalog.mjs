import { readFile } from "node:fs/promises";
import { Pool } from "pg";

const pageSize = 50;

function optionalPrice(value) {
  return value === "" ? null : value;
}

async function fetchShopierProducts(token) {
  const products = [];
  const ids = new Set();

  for (let page = 1; ; page++) {
    const url = new URL("https://api.shopier.com/v1/products");
    url.search = new URLSearchParams({ page: String(page), limit: String(pageSize) });

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) {
      throw new Error(`Shopier /products (${page}. sayfa) HTTP ${response.status} döndürdü.`);
    }

    const items = await response.json();
    if (!Array.isArray(items)) throw new Error("Shopier ürün listesi beklenen biçimde değil.");

    for (const product of items) {
      if (ids.has(product.id)) {
        throw new Error("Shopier sayfalamasında yinelenen bir ürün var. Aktarımı yeniden deneyin.");
      }
      ids.add(product.id);
      products.push(product);
    }

    const pages = response.headers.get("Shopier-Pagination-Total-Pages");
    if (items.length === 0 || (pages === null ? items.length < pageSize : page >= Number(pages))) {
      const total = response.headers.get("Shopier-Pagination-Total-Items");
      if (total !== null && Number(total) !== products.length) {
        throw new Error("Shopier ürün sayısı aktarım sırasında değişti. Aktarımı yeniden deneyin.");
      }
      return products;
    }
  }
}

function variantSelections(variant) {
  const { variationId, variationTitle, selectionId, selectionTitle } = variant;
  const selectionLists = [variationId, variationTitle, selectionId, selectionTitle];
  if (!selectionLists.every(Array.isArray) || !variationId.length ||
      !selectionLists.every((list) => list.length === variationId.length) ||
      new Set(variationId).size !== variationId.length ||
      selectionLists.some((list) => list.some((part) => typeof part !== "string" || !part.trim()))) {
    throw new Error("Shopier varyasyonunda seçenek bilgileri eksik veya geçersiz.");
  }

  return Object.fromEntries(variationId.map((id, index) => [id, {
    name: variationTitle[index],
    valueId: selectionId[index],
    value: selectionTitle[index],
  }]));
}

function categoryAssignments(product, fromFile) {
  const shopier = (product.categories ?? []).map(({ id, title }) => {
    if (typeof id !== "string" || !id.trim()) throw new Error("Shopier kategori kimliği geçersiz.");
    return { key: `shopier:${id}`, title, source: "shopier" };
  });
  const local = fromFile ? (product.localCategories ?? []).map(({ key, title }) => {
    if (typeof key !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) || key === "uncategorized") {
      throw new Error("Yerel kategori anahtarı geçersiz.");
    }
    return { key: `local:${key}`, title, source: "local" };
  }) : [];
  return [...shopier, ...local];
}

async function saveProducts(client, products, fromFile) {
  const categoryIds = new Map();
  let variantCount = 0;

  for (const product of products) {
    if (typeof product?.id !== "string" || !product.id.trim()) {
      throw new Error("Shopier ürün kimliği eksik veya geçersiz.");
    }

    const priceData = product.priceData ?? {};
    const { rows: [{ id: productId }] } = await client.query(`
      INSERT INTO products (shopier_id, title, description, shopier_url, price,
        discounted_price, currency, stock_quantity, stock_status, media)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (shopier_id) DO UPDATE SET
        title = EXCLUDED.title, description = EXCLUDED.description,
        shopier_url = EXCLUDED.shopier_url, price = EXCLUDED.price,
        discounted_price = EXCLUDED.discounted_price, currency = EXCLUDED.currency,
        stock_quantity = EXCLUDED.stock_quantity, stock_status = EXCLUDED.stock_status,
        media = EXCLUDED.media
      RETURNING id`, [
      product.id, product.title, product.description ?? "", product.url,
      optionalPrice(priceData.price), priceData.discount ? optionalPrice(priceData.discountedPrice) : null,
      priceData.currency, product.stockQuantity, product.stockStatus, JSON.stringify(product.media ?? []),
    ]);

    await client.query("DELETE FROM product_categories WHERE product_id = $1 AND source = 'shopier'", [productId]);
    const categories = categoryAssignments(product, fromFile);
    if (categories.length === 0) {
      const existing = await client.query("SELECT 1 FROM product_categories WHERE product_id = $1 LIMIT 1", [productId]);
      if (existing.rowCount === 0) {
        categories.push({ key: "local:uncategorized", title: "Kategorisiz", source: "shopier" });
      }
    }

    for (const { key, title, source } of categories) {
      if (!categoryIds.has(key)) {
        const { rows: [{ id }] } = await client.query(`
          INSERT INTO categories (source_key, title) VALUES ($1, $2)
          ON CONFLICT (source_key) DO UPDATE SET title = EXCLUDED.title
          RETURNING id`, [key, title]);
        categoryIds.set(key, id);
      }

      await client.query(`
        INSERT INTO product_categories (product_id, category_id, source) VALUES ($1, $2, $3)
        ON CONFLICT (product_id, category_id) DO NOTHING`, [productId, categoryIds.get(key), source]);
    }

    for (const variant of product.variants ?? []) {
      const selections = variantSelections(variant);
      const key = JSON.stringify(Object.keys(selections).sort().map((id) => [id, selections[id].valueId]));

      await client.query(`
        INSERT INTO product_variants (product_id, shopier_key, selections, price,
          currency, stock_quantity, stock_status, media)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (product_id, shopier_key) DO UPDATE SET
          selections = EXCLUDED.selections, price = EXCLUDED.price, currency = EXCLUDED.currency,
          stock_quantity = EXCLUDED.stock_quantity, stock_status = EXCLUDED.stock_status,
          media = EXCLUDED.media`, [
        productId, key, JSON.stringify(selections), optionalPrice(variant.priceData?.price),
        variant.priceData?.currency, variant.stockQuantity, variant.stockStatus,
        JSON.stringify(variant.media ?? []),
      ]);
      variantCount++;
    }
  }

  return { products: products.length, categories: categoryIds.size, variants: variantCount };
}

async function main() {
  const [command, file] = process.argv.slice(2);
  const databaseUrl = process.env.DATABASE_URL;
  const token = process.env.SHOPIER_ACCESS_TOKEN?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL tanımlı değil.");
  if (command === "import" && !file && !token) {
    throw new Error(".env.local dosyasına SHOPIER_ACCESS_TOKEN ekleyin.");
  }

  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(127424821, 1)");

      if (command === "migrate") {
        const migration = await readFile(new URL("../db/migrations/001_catalog.sql", import.meta.url), "utf8");
        await client.query(migration);
        await client.query("COMMIT");
        console.log("PostgreSQL katalog tabloları hazır.");
      } else if (command === "import") {
        const products = file ? JSON.parse(await readFile(file, "utf8")) : await fetchShopierProducts(token);
        if (!Array.isArray(products)) throw new Error("Shopier ürün verisi bir JSON dizisi olmalı.");
        const counts = await saveProducts(client, products, Boolean(file));
        await client.query("COMMIT");
        console.log(`${counts.products} ürün, ${counts.categories} kategori, ${counts.variants} varyasyon işlendi.`);
      } else {
        throw new Error("Komut migrate veya import olmalı.");
      }
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
