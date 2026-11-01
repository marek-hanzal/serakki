import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";
import type { ReactionStateIssueSchema } from "~/reaction/schema/ReactionStateIssueSchema";

/** Commit and hydration validate saved observations without evaluating or dispatching Conditions. */
export const checkReactionStatesFn = (
	runtime: RuntimeSchema.Type,
): ReactionStateIssueSchema.Type[] => {
	const issues: ReactionStateIssueSchema.Type[] = [];
	for (const item of runtime.items) {
		const definitions = item.item.reactions ?? [];
		for (const { uid } of definitions) {
			const state = item.reactions?.[uid];
			let reason: ReactionStateIssueSchema.Type["reason"] | undefined;
			if (!Object.hasOwn(item.reactions ?? {}, uid)) reason = "missing";
			else if (
				!ReactionStateSchema.safeParse(state).success ||
				(state?.status !== "armed" && state?.sequence === 0) ||
				(state?.sequence ?? 0) > (item.reactionSequence ?? 0)
			)
				reason = "invalid";
			if (reason !== undefined)
				issues.push({
					type: "item:reaction",
					itemId: item.id,
					reactionUid: uid,
					reason,
				});
		}
		for (const uid of Object.keys(item.reactions ?? {}))
			if (!definitions.some((reaction) => reaction.uid === uid))
				issues.push({
					type: "item:reaction",
					itemId: item.id,
					reactionUid: uid,
					reason: "unexpected",
				});
	}
	return issues;
};
