import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";

/** Fresh forms are armed; hydration restores their exact saved observations instead. */
export const createReactionStatesFn = (
	reactions: readonly ReactionSchema.Type[],
): Record<string, ReactionStateSchema.Type> | undefined =>
	reactions.length === 0
		? undefined
		: Object.fromEntries(
				reactions.map(({ uid }) => [
					uid,
					{
						status: "armed",
						sequence: 0,
					},
				]),
			);
