import { Context, Effect } from "effect";

/** The shared, synchronous UUID source for authored and runtime identities.
 * Entropy stays separate from seeded gameplay Random so replay cannot reuse IDs.
 * Existing tokens remain opaque and are never rewritten.
 */
export const RuntimeIdentityFx = Context.Reference<Effect.Effect<string>>("RuntimeIdentityFx", {
	defaultValue: () => Effect.sync(() => crypto.randomUUID()),
});
