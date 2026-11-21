import { Context } from "effect";

/** Immutable host launch choice; never persisted in player preferences or game saves. */
export const DeveloperMode = Context.Reference<boolean>("DeveloperMode", {
	defaultValue: () => false,
});
