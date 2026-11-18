import { Context, Effect } from "effect";

/** Host UUID source for external identities and transport/version tokens.
 * Project UIDs are random positive u32 values; gameplay identities use one session cursor. */
export const RuntimeIdentityFx = Context.Reference<Effect.Effect<string>>("RuntimeIdentityFx", {
	defaultValue: () => Effect.sync(() => crypto.randomUUID()),
});
