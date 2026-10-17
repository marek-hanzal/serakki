# Serakki Hub

Hub is the public name of Serakki's account dashboard, catalog and games area.
Use **Serakki Hub** on first introduction and **Hub** in navigation and copy.
`my`, its existing route paths, module names and `data-ui` identities remain
internal implementation names. Ordinary possessive labels such as "My Games"
do not name the application. Game and Studio retain their own product names.

The document owner admits the account in its Effect Scope before cloud host
acquisition. [`MyLayout`](ui/MyLayout.tsx) provides that exact [`BrowserAuth`](../authentication/type/BrowserAuth.ts)
capability through React Context and never enters serialized route data.
Dashboard, Game and Studio share that identity during same-document navigation.
Retirement interrupts pending requests and discards their late results.

[`MyDocument`](ui/MyDocument.tsx) borrows that admitted account and lazily loads
the fixed desktop dashboard. [`My`](ui/My.tsx) composes typed navigation to
`/my/dashboard`, `/my/dashboard/games` and `/my/dashboard/catalog`; its account
rail owns sign-out. Cloud Game and Studio retain their own settlement and guarded
return navigation rather than mounting the dashboard rail around their sessions.

[`useMyCatalogController`](ui/useMyCatalogController.ts) composes native Suspense
queries from the [Stripe](../stripe/README.md) and
[pack catalogue](../pack-catalog/README.md) domain options. The document QueryClient
deduplicates parallel observers and retains successful products and source
projections for five minutes, ownership presentation for thirty seconds. Keys
include the admitted account and exact source URL. Ordinary navigation reuses
this cache; document retirement cancels pending reads and clears it. Stripe supplies products and purchase
ownership; storage supplies game versions and covers using the exact `pack`
identity and channel. Products remain visible without published content; storage
alone never creates a public or premium offer. Community discovery stays in
storage and preserves exact source provenance. Catalogue or ownership failures
are shown separately and never become an empty ownership result. Partial storage
failures retain other sources. Expected failures do not receive the successful
freshness window. Explicit retry replaces pending reads without publishing their
late results. Private queries are excluded from SSR hydration. This projection
grants no Game, Studio or media access.

Public `/login` and `/register` belong to authentication and registration owners.
They acquire no Game or Editor host and share only the immutable Serakki brand
and authored account artwork with this dashboard.
