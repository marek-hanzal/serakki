import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

/** Enumerates owned recipe bodies and candidate gates relative to the authored owner. */
export const readReactionLineEntriesFn = (owner: {
	readonly reactions?: readonly ReactionSchema.Type[];
}) =>
	(owner.reactions ?? []).flatMap((reaction, reactionIndex) =>
		reaction.lines.map((line, index) => ({
			line,
			available: line.available,
			path: [
				"reactions",
				reactionIndex,
				"lines",
				index,
			] satisfies Array<string | number>,
		})),
	);
