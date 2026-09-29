# TanStack integration exceptions

`tss` owns documented gaps in the public TanStack Router/Start API. Before adding an exception, inspect the installed package exports and this domain. Use an existing upstream type directly when available; otherwise define the missing contract once here, following [CODE_GRAMMAR.md](../../CODE_GRAMMAR.md).

[BlockerLocation](type/BlockerLocation.ts) derives the native navigation-blocker destination because TanStack does not export its location union. Consumers import this named type instead of repeating callback-parameter extraction. When upgrading TanStack, check whether the upstream union has become public and can replace the derivation.

Current dependencies are type-only: the unsaved-changes contract consumes `BlockerLocation`, which derives from TanStack's registered router. It adds no runtime state or behavior. Draft ownership, route matching, and leave decisions stay with their existing owners; this domain does not wrap ordinary TanStack APIs.
