import { Effect, Option } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { LineSelection } from "~/production-line/type/LineSelection";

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
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "lock";
		}
	>;
	readonly selection?: LineSelection;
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
		outcome.available !== undefined &&
		!(yield* evaluateConditionGateFx({
			explain: false,
			definitions,
			origin,
			subjectItemId,
			subject,
			contextRuntime,
			runtime,
			conditionUid: outcome.available,
		})).active
	)
		return undefined;
	// Availability still executes first. A retained Lock proves only this exact Unlock read.
	const { unlockEvaluation } = selection;
	const alreadyEvaluated =
		unlockEvaluation !== undefined &&
		unlockEvaluation.conditionUid === outcome.unlock &&
		unlockEvaluation.definitions === definitions &&
		unlockEvaluation.runtime === runtime &&
		unlockEvaluation.contextRuntime === contextRuntime &&
		unlockEvaluation.origin === origin &&
		unlockEvaluation.subjectItemId === subjectItemId &&
		unlockEvaluation.subject === subject &&
		unlockEvaluation.config ===
			Option.getOrUndefined(yield* Effect.serviceOption(GameConfigFx));
	if (
		outcome.unlock !== undefined &&
		!alreadyEvaluated &&
		(yield* evaluateConditionFx({
			explain: false,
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
		pool: selection.pool,
		lineUid: selection.lineUid,
		unlockConditionUid: outcome.unlock,
	} satisfies ResolvedOutcome.Lock;
});
