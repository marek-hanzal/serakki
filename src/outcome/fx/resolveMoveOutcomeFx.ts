import { Effect } from "effect";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { MoveReferenceError } from "~/item-move/error/MoveReferenceError";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Capture Self for profile gates without selecting a profile or planning an uninvoked step. */
export const resolveMoveOutcomeFx = Effect.fn("resolveMoveOutcomeFx")(function* ({
	outcome,
	definitions,
	subjectItemId,
	subject,
	origin,
	contextRuntime,
}: {
	readonly outcome: MoveOutcomeSchema.Type;
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly subjectItemId?: string;
	readonly subject?: RuntimeItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	if (
		!(yield* evaluateConditionGateFx({
			definitions,
			subjectItemId,
			subject,
			origin,
			contextRuntime,
			runtime,
			allow: outcome.enable,
			veto: outcome.disable,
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
	if (
		outcome.moveUid !== undefined &&
		!self.item.moves?.some(({ uid }) => uid === outcome.moveUid)
	)
		return yield* new MoveReferenceError({
			itemUid: self.item.uid,
			moveUid: outcome.moveUid,
		});
	return {
		type: "move",
		ownerItemId: self.id,
		moveUid: outcome.moveUid,
		subject: self,
		origin,
		contextRuntime: contextRuntime ?? runtime,
	} satisfies ResolvedOutcome.Move;
});
