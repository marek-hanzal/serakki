import { Context, type Effect } from "effect";

/** Placement-born interactions and their descendants draw stable substreams from the
 * enclosing settlement, independently of unpublished identities' fresh UUIDs. */
export const InteractionRandomSeedFx = Context.Reference<Effect.Effect<number> | undefined>(
	"InteractionRandomSeedFx",
	{
		defaultValue: () => undefined,
	},
);
