This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## PostgreSQL

For a new local setup, connect to your running PostgreSQL server as an administrator with `psql -d postgres` and run:

```sql
CREATE ROLE kear_studio_app LOGIN;
\password kear_studio_app
CREATE DATABASE kear_studio OWNER kear_studio_app;
```

Copy `.env.example` to `.env.local` and replace `CHANGE_ME` with the role's password. Percent-encode reserved URL characters in the password. Next.js reads `DATABASE_URL` on the server, and `lib/db.ts` provides a shared connection pool for server code.

With `npm run dev` running, check the connection with `curl -i http://localhost:3000/api/health/db`. The route runs `SELECT 1` and returns HTTP `200` when the query succeeds or HTTP `503` when it fails.

## Shopier catalog import

With Node.js 22.9 or newer, run `npm run db:migrate` to create the catalog tables. Add `SHOPIER_ACCESS_TOKEN` to `.env.local` using a [Shopier personal access token](https://help.shopier.com/help/kisisel-erisim-anahtari-nedir), then run `npm run db:import:shopier`. To import a local JSON array in the [Shopier product API format](https://developer.shopier.com/reference/get-products), run `npm run db:import:shopier -- path/to/products.json`.

The importer keeps Shopier category memberships and assigns products without a category to `Kategorisiz`. A local JSON import can include `localCategories` on a product as an array of `{ "key": "ev-ve-dekorasyon", "title": "Ev ve Dekorasyon" }` entries. Re-importing updates products by Shopier ID and variants by their selection IDs. Locally assigned categories and variants are preserved. Variant selections can store more than one option, such as color and size, with prices, stock, and images per variant.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
