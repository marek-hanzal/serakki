import { Effect } from "effect";
import { InteractionRuleNotFoundError } from "~/item-apply-receive/error/InteractionRuleNotFoundError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readInteractionRuleFn } from "~/item-apply-receive/fn/readInteractionRuleFn";

/** First matching Apply owns the attempt before any Receive. Admission never retries selection. */
export const resolveInteractionRuleFx = Effect.fn("resolveInteractionRuleFx")(function* ({
	source,
	target,
}: {
	readonly source: RuntimeItemSchema.Type;
	readonly target: RuntimeItemSchema.Type;
}) {
	const selected = readInteractionRuleFn({
		source: source.item,
		target: target.item,
	});
	if (selected !== undefined) return selected;
	return yield* new InteractionRuleNotFoundError({
		sourceItemId: source.id,
		sourceItemUid: source.item.uid,
		targetItemId: target.id,
		targetItemUid: target.item.uid,
	});
});
