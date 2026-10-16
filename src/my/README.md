# Cloud account dashboard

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

[`useMyCatalogController`](ui/useMyCatalogController.ts) owns one cancellable
catalog/license read generation. Partial source failures preserve successful
collections. License dates update locally without polling the server.
[`readMyLicenseFn`](fn/readMyLicenseFn.ts) owns license presentation only; it does
not grant access or change server authorization. Catalog discovery retains exact
source and project identity; account grants and opening games remain separate contracts.

Public `/login` and `/register` belong to authentication and registration owners.
They acquire no Game or Editor host and share only the immutable Serakki brand
and authored account artwork with this dashboard.

Authenticated `/my/claim/$license` sends one cancellable POST with this document's admitted fetch capability. `claimLicenseFx` accepts only an existing exact licence identity and inserts a permanent grant using PostgreSQL's user/licence conflict key. Existing windows remain untouched, including expired or future assignments. Added, already-owned, missing and unavailable results redirect to dedicated pages. Eligibility by price and purchase/renewal rules are deferred; the current claim accepts every existing licence. Claim pages do not grant media access or activate games.
