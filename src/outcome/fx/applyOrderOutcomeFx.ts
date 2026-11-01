import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { enqueueLineRuntimeFx } from "~/production-job/fx/enqueueLineRuntimeFx";

/** Each rejected candidate is read-only; only the first acceptance joins the caller's draft. */
export const applyOrderOutcomeFx = Effect.fn("applyOrderOutcomeFx")(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.Order;
	readonly runtime: RuntimeSchema.Type;
}) {
	if (
		outcome.selfItemId !== undefined &&
		!runtime.items.some(({ id }) => id === outcome.selfItemId)
	)
		return {
			runtime,
			events: [],
		};
	const conditionRuntime = yield* readRuntimeFx();
	const executionUid = readItemLineUseUidFn({
		type: "production",
		uid: outcome.productionUid,
	});
	for (const candidate of outcome.candidates) {
		const target = runtime.items.find(({ id }) => id === candidate.itemId);
		if (
			target === undefined ||
			target.item.uid !== candidate.itemUid ||
			target.location.scope !== "board"
		)
			continue;
		const accepted = yield* enqueueLineRuntimeFx({
			executionUid,
			ownerItemId: target.id,
			runtime,
			conditionRuntime,
			conditionOrigin: candidate.origin,
			conditionSubject: candidate.subject,
		}).pipe(
			Effect.catchTags({
				JobQueueFullError: () => Effect.succeed(undefined),
				LineRunUnavailableError: () => Effect.succeed(undefined),
			}),
		);
		if (accepted !== undefined) return accepted;
	}
	return yield* new OrderUnavailableError({
		productionUid: outcome.productionUid,
	});
});
