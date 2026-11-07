import type { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";

export const requireReactionLinesFn = <Line>(
	reaction: readReactionLineEntriesFn.Action<Line> | undefined,
): readonly Line[] => {
	if (reaction === undefined || reaction.type === "sequence")
		throw new Error("Expected a weighted Reaction fixture.");
	return reaction.lines;
};
