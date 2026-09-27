import { Context, type Effect } from "effect";

/** Invocation-local Move admission, shared by recursive and sibling outcomes.
 * No default mutable budget: the outermost Move installs a fresh allowance,
 * which leaves scope on success, rejection or interruption. Never persisted. */
export const MoveCascadeFx = Context.Reference<Effect.Effect<boolean> | undefined>(
	"MoveCascadeFx",
	{
		defaultValue: () => undefined,
	},
);
