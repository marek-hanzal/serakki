import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";

/** Receipt validation never evaluates a stimulus or invents an activation during load. */
export const readReactionStateIssuesFn = ({
	definitions,
	states,
	sequence = 0,
}: {
	readonly definitions: readonly ReactionSchema.Type[];
	readonly states?: Readonly<Record<string, ReactionStateSchema.Type>>;
	readonly sequence?: number;
}): {
	readonly reactionUid: string;
	readonly reason: "missing" | "invalid" | "unexpected";
}[] => {
	const issues: {
		reactionUid: string;
		reason: "missing" | "invalid" | "unexpected";
	}[] = [];
	for (const { uid } of definitions) {
		const state = states?.[uid];
		if (!Object.hasOwn(states ?? {}, uid))
			issues.push({
				reactionUid: uid,
				reason: "missing",
			});
		else if (
			// biome-ignore lint/plugin/review-long-condition: Shape validity, the initial armed sequence and the current sequence ceiling jointly admit persisted Reaction state.
			!ReactionStateSchema.safeParse(state).success ||
			(state?.status !== "armed" && state?.sequence === 0) ||
			(state?.sequence ?? 0) > sequence
		)
			issues.push({
				reactionUid: uid,
				reason: "invalid",
			});
	}
	for (const uid of Object.keys(states ?? {}))
		if (!definitions.some((reaction) => reaction.uid === uid))
			issues.push({
				reactionUid: uid,
				reason: "unexpected",
			});
	return issues;
};
