# TanStack integration exceptions

`tss` owns documented gaps in the public TanStack Router/Start API. Before adding an exception, inspect the installed package exports and this domain. Use an existing upstream type directly when available; otherwise define the missing contract once here, following [CODE_GRAMMAR.md](../../CODE_GRAMMAR.md).

[BlockerLocation](type/BlockerLocation.ts) derives the native navigation-blocker destination because TanStack does not export its location union. Consumers import this named type instead of repeating callback-parameter extraction. When upgrading TanStack, check whether the upstream union has become public and can replace the derivation.

[ConfiguredBuildLocation](type/ConfiguredBuildLocation.ts) binds TanStack's native `buildLocation` declaration to its exact router. The installed upstream method incorrectly constrains its router generic to the global `RegisteredRouter` and omits the `href` input that its runtime implements. No exported configured method type corrects those gaps. This type retains public `ToOptions` and `ParsedLocation`, derives the runtime-supported `href` from public `NavigateOptions`, and derives the remaining method flags from `BuildLocationFn`. The account navigation owner applies it once to the unchanged native method. Recheck both gaps when upgrading TanStack.

These dependencies are type-only and add no runtime state or behavior. Draft ownership, route matching, account URLs and leave decisions stay with their existing owners; this domain does not wrap ordinary TanStack APIs.
