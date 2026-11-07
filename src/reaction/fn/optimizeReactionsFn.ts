import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { optimizeLinePoolFn } from "~/production-line/fn/optimizeLinePoolFn";

export const optimizeReactionsFn = (
	reactions: ReactionSchema.Type[] | undefined,
	translatedLineUids?: ReadonlySet<string>,
) => {
	const optimized = reactions?.map((reaction): ReactionSchema.Type => {
		if (reaction.type === "sequence") return reaction;
		const action = optimizeLinePoolFn(reaction.lines, translatedLineUids);
		if (!Array.isArray(action))
			return {
				...action,
				uid: reaction.uid,
				title: reaction.title,
				conditionUid: reaction.conditionUid,
			};
		return action === reaction.lines
			? reaction
			: {
					...reaction,
					lines: action,
				};
	});
	return optimized?.some((reaction, index) => reaction !== reactions?.[index])
		? optimized
		: reactions;
};
