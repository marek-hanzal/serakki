# Serakki API

`src/main.ts` exports a Hono Fetch handler for Neon Functions (Node.js 24).
`/` and `/api` return hello; `/health` returns `{ "status": "ok" }`.
`argc web-build dev|prod` bundles Hono into `index.mjs` with Vite's Node SSR build;
no local HTTP listener or `node_modules` upload is required.

The pinned Neon Terraform provider fork in `../terraform-provider-neon` owns
Function deployment, managed Better Auth and custom-domain registration. Its
computed CNAME feeds Bunny DNS in Terraform. `argc web-build` also writes a
deterministic `api.zip`; code/hash and env changes deploy in place. There is no
CLI infrastructure fallback.

This smoke API has no database queries, credentials, authentication, tenancy or
storage behavior. Future request operations compose exact root `src/` owners
with Hono/Effect. Media bytes go directly through private S3 or public CDN;
conversion/build jobs stay outside the request runtime.

See [`../README.md`](../README.md) and
[`../../infra/README.md`](../../infra/README.md).
