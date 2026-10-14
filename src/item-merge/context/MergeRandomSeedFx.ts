import { Context, type Effect } from "effect";

/** Placement-born merges and their descendants draw stable substreams from the
 * enclosing settlement, independently of unpublished identities' fresh UUIDs. */
export const MergeRandomSeedFx = Context.Reference<Effect.Effect<number> | undefined>(
	"MergeRandomSeedFx",
	{
		defaultValue: () => undefined,
	},
);
