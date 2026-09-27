import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";

/** Reentry guards identify the authored rule on its current definition owner. */
export const readMergeVisitKeyFn = ({
	source,
	target,
	rule,
	ruleIndex,
}: {
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly rule: MergeSchema.Type;
	readonly ruleIndex: number;
}): string =>
	`${source.id}:${source.item.uid}:${target.id}:${target.item.uid}:${rule.action === "space" ? "receiver" : "source"}:${ruleIndex}`;
