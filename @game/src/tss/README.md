# TanStack integration exceptions

`tss` owns documented gaps in the public TanStack Router/Start API. Before adding an exception, inspect the installed package exports and this domain. Use an existing upstream type directly when available; otherwise define the missing contract once here, following [CODE_GRAMMAR.md](../../../wiki/_internal/engineering/code-grammar.md).

[BlockerLocation](type/BlockerLocation.ts) derives the native navigation-blocker destination because TanStack does not export its location union. Consumers import this named type instead of repeating callback-parameter extraction. When upgrading TanStack, check whether the upstream union has become public and can replace the derivation.

The installed blocker callback supplies raw string params even though its public type describes decoded params. The existing [Studio navigation blocker](../../../@studio/src/authoring-shell/ui/useStudioNavigationBlocker.ts) therefore matches the destination through public `router.matchRoutes(pathname, search)` before handing its decoded native match to the draft owner. Matching runs route params/search validation and `loaderDeps`, but no loaders or route lifecycle callbacks. An invalid matching branch or different route identity requests ordinary leave without an owned destination; each draft's route predicate continues to compare canonical values.

This dependency is type-only and adds no runtime state or behavior. Draft ownership, route matching, account URLs and leave decisions stay with their existing owners; this domain does not wrap ordinary TanStack APIs.
