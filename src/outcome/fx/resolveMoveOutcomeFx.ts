import { Effect } from "effect";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Capture exact Self and the authored selector; routing waits for ordered application. */
export const resolveMoveOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	definitions,
	subjectItemId,
	subject,
	origin,
	contextRuntime,
}: {
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "move";
		}
	>;
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly subjectItemId?: string;
	readonly subject?: RuntimeItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	const conditions = readOutcomeConditionsFn(outcome);
	if (
		conditions !== undefined &&
		!(yield* evaluateConditionGateFx({
			definitions,
			subjectItemId,
			subject,
			origin,
			contextRuntime,
			runtime,
			allow: conditions.enable,
			veto: conditions.disable,
		})).active
	)
		return undefined;
	const self =
		subject ??
		runtime.items.find(({ id }) => id === subjectItemId) ??
		contextRuntime?.items.find(({ id }) => id === subjectItemId);
	if (self === undefined || self.id !== subjectItemId)
		return yield* new OutcomeContextError({
			reason: "missing-self",
		});
	return {
		type: "move",
		ownerItemId: self.id,
		ownerItemUid: self.item.uid,
		target: outcome.target,
	} satisfies ResolvedOutcome.Move;
});
