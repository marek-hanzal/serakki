import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { LockOutcomeSchema } from "~/outcome/schema/LockOutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Both permission and initial unlock observe the same pinned operation snapshot. */
export const resolveLockOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	selection,
	definitions,
	origin,
	subjectItemId,
	subject,
	contextRuntime,
}: {
	readonly outcome: LockOutcomeSchema.Type;
	readonly selection?: Pick<ResolvedOutcome.Lock, "pool" | "lineUid">;
	readonly definitions: ConditionDefinitions;
	readonly origin: BoardLocationSchema.Type;
	readonly subjectItemId?: string;
	readonly subject?: RuntimeItemSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
}) {
	if (selection === undefined)
		return yield* new OutcomeContextError({
			reason: "missing-line-selection",
		});
	const runtime = yield* readRuntimeFx();
	if (
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			subjectItemId,
			subject,
			contextRuntime,
			runtime,
			allow: outcome.enable,
			veto: outcome.disable,
		})).active
	)
		return undefined;
	if (
		(yield* evaluateConditionFx({
			definitions,
			origin,
			subjectItemId,
			subject,
			contextRuntime,
			conditionUid: outcome.unlock,
		})).active
	)
		return undefined;
	return {
		type: "lock",
		...selection,
		unlockConditionUid: outcome.unlock,
	} satisfies ResolvedOutcome.Lock;
});
