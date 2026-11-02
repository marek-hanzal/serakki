import { Context, type Effect } from "effect";

/** Invocation-local allowance shared by nested Move evaluations and positioned
 * Item interactions. No mutable default or persisted gameplay state. */
export const OutcomeCascadeFx = Context.Reference<Effect.Effect<boolean> | undefined>(
	"OutcomeCascadeFx",
	{
		defaultValue: () => undefined,
	},
);
