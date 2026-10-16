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
pack-discovery generation. Partial source failures preserve successful
collections; retry and document retirement abort pending reads and discard their
late results. Catalog discovery retains exact source and project identity and
uses the published channel metadata for grouping. It does not read account
licenses or infer ownership from the discovered packs. Stripe account access and
claim flows are not connected yet.

Public `/login` and `/register` belong to authentication and registration owners.
They acquire no Game or Editor host and share only the immutable Serakki brand
and authored account artwork with this dashboard.
