# Serakki Web

The public website: landing, public wiki, legal pages and browser demos running the [WASM engine](../@wasm/README.md). Ownership, publication and landing content: [docs/domains/web.md](../docs/domains/web.md).

## Setup

Requires macOS arm64, Xcode Command Line Tools and mise. Web imports Game and Studio source and compiles its demo pack with the [CLI](../@cli/README.md), so prepare their dependencies too.

```bash
mise trust
mise install
mise -C ../@game run install
mise -C ../@studio run install
mise run install
```

## Commands

```bash
mise run build     # pack, media, wiki, WASM, vite build, Pagefind → .out/build/client/
mise run preview   # serve the build at http://127.0.0.1:4173
mise run dev       # HMR; restart after changing the demo project
mise run test
mise run check
```

From the repository root use `mise -C @web run <task>` or the `web:*` shortcuts. Set `SERAKKI_APP_ORIGIN` for another origin, e.g. `SERAKKI_APP_ORIGIN=http://127.0.0.1:4217 mise run build` then `mise run preview -- --port 4217`. Publish with `mise run web:deploy-dev` or `web:deploy-prod` ([infra](../infra/README.md)).
