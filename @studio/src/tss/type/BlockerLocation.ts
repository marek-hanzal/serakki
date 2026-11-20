import type { ShouldBlockFn } from "@tanstack/react-router";

/**
 * TanStack exports ShouldBlockFn but not MakeShouldBlockFnLocationUnion. Derive
 * the location once at this library boundary to preserve the registered router's
 * routeId/params correlation; consumers import this type instead of extracting it.
 *
 * `tss` holds only such type-only gaps in the public TanStack Router/Start API: no
 * runtime state, behavior or wrappers around ordinary TanStack APIs. Before adding
 * one, inspect the installed package exports; on upgrade, delete this derivation if
 * the upstream union became public.
 *
 * The installed callback supplies raw string params although this type describes
 * decoded params, so `useStudioNavigationBlocker` rematches through public
 * `router.matchRoutes` before handing the destination to the draft owner.
 */
export type BlockerLocation = Parameters<ShouldBlockFn>[0]["next"];
