import { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";

export const optimizeReactionsFn = (reactions: ReactionSchema.Type[] | undefined) => {
	const optimized = reactions?.map((reaction) => {
		const plan = optimizeOutcomeTableFn(reaction);
		if (plan === reaction) return reaction;
		return ReactionSchema.parse({
			...plan,
			uid: reaction.uid,
			title: reaction.title,
			conditionUid: reaction.conditionUid,
			available: reaction.available,
		});
	});
	return optimized?.some((reaction, index) => reaction !== reactions?.[index])
		? optimized
		: reactions;
};
