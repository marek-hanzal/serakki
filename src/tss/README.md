# TanStack integration exceptions

`tss` owns documented gaps in the public TanStack Router/Start API. Before adding an exception, inspect the installed package exports and this domain. Use an existing upstream type directly when available; otherwise define the missing contract once here, following [CODE_GRAMMAR.md](../../wiki/_internal/engineering/code-grammar.md).

[BlockerLocation](type/BlockerLocation.ts) derives the native navigation-blocker destination because TanStack does not export its location union. Consumers import this named type instead of repeating callback-parameter extraction. When upgrading TanStack, check whether the upstream union has become public and can replace the derivation.

This dependency is type-only and adds no runtime state or behavior. Draft ownership, route matching, account URLs and leave decisions stay with their existing owners; this domain does not wrap ordinary TanStack APIs.
