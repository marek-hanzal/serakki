import type { ShouldBlockFn } from "@tanstack/react-router";

/**
 * TanStack exports ShouldBlockFn but not MakeShouldBlockFnLocationUnion. Derive
 * the location once at this library boundary to preserve the registered router's
 * routeId/params correlation; consumers import this type instead of extracting it.
 */
export type BlockerLocation = Parameters<ShouldBlockFn>[0]["next"];
