import { Context, Effect } from "effect";

/** Live host permission; never restored from world state or written by gameplay. */
export const CheatModeFx = Context.Reference<Effect.Effect<boolean>>("CheatModeFx", {
	defaultValue: () => Effect.succeed(false),
});
