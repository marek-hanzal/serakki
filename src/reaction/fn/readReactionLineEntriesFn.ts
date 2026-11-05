import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

/** Enumerates owned recipe bodies and candidate gates relative to the authored owner. */
export const readReactionLineEntriesFn = (owner: {
	readonly reactions?: readonly ReactionSchema.Type[];
}) =>
	(owner.reactions ?? []).flatMap((reaction, reactionIndex) =>
		reaction.lines.map(({ line, available }, index) => ({
			line,
			available,
			path: [
				"reactions",
				reactionIndex,
				"lines",
				index,
				"line",
			] satisfies Array<string | number>,
		})),
	);
