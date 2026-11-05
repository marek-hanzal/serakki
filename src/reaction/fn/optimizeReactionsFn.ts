import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { optimizeWeightedLinesFn } from "~/production-line/fn/optimizeWeightedLinesFn";

export const optimizeReactionsFn = (reactions: ReactionSchema.Type[] | undefined) => {
	const optimized = reactions?.map((reaction) => {
		const lines = optimizeWeightedLinesFn(reaction.lines);
		return lines === reaction.lines
			? reaction
			: {
					...reaction,
					lines,
				};
	});
	return optimized?.some((reaction, index) => reaction !== reactions?.[index])
		? optimized
		: reactions;
};
