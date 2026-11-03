import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ReactionStateIssueSchema } from "~/reaction/schema/ReactionStateIssueSchema";
import { readReactionStateIssuesFn } from "~/reaction/fn/readReactionStateIssuesFn";

/** Commit and hydration restore receipts without evaluating or dispatching Conditions. */
export const checkReactionStatesFn = (
	runtime: RuntimeSchema.Type,
	items: readonly RuntimeItemSchema.Type[] = runtime.items,
): ReactionStateIssueSchema.Type[] =>
	items.flatMap((item) =>
		readReactionStateIssuesFn({
			definitions: item.item.reactions ?? [],
			states: item.reactions,
			sequence: item.reactionSequence,
		}).map((issue) => ({
			...issue,
			type: "item:reaction",
			itemId: item.id,
		})),
	);
