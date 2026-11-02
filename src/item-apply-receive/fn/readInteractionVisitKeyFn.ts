import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

/** Reentry guards identify the authored rule on its current definition owner. */
export const readInteractionVisitKeyFn = ({
	source,
	target,
	rule,
	ruleIndex,
}: {
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly rule: InteractionSchema.Type;
	readonly ruleIndex: number;
}): string =>
	`${source.id}:${source.item.uid}:${target.id}:${target.item.uid}:${rule.on === "receive" ? "receiver" : "source"}:${ruleIndex}`;
