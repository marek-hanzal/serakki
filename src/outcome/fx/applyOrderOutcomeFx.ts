import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import { OutcomeCascadeFx } from "~/outcome/context/OutcomeCascadeFx";
import { withOutcomeCascadeFx } from "./withOutcomeCascadeFx";

/** Each rejected candidate is read-only; only the first acceptance joins the caller's draft. */
export const applyOrderOutcomeFx = Effect.fnUntraced(function* ({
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
			facts: [],
		};
	const admitFx = yield* OutcomeCascadeFx;
	if (admitFx !== undefined && !(yield* admitFx))
		return yield* new OrderUnavailableError({
			productionUid: outcome.productionUid,
		});
	const production = yield* OutcomeRuntimeFx;
	const conditionRuntime = yield* readRuntimeFx();
	const productionUid = outcome.productionUid;
	for (const candidate of outcome.candidates) {
		const target = runtime.items.find(({ id }) => id === candidate.itemId);
		if (target === undefined || target.item.uid !== candidate.itemUid) continue;
		const accepted = yield* production
			.startProductionFx({
				productionUid,
				ownerItemId: target.id,
				runtime,
				conditionRuntime,
				conditionOrigin: candidate.origin,
				conditionSubject: candidate.subject,
			})
			.pipe(
				Effect.catchTags({
					JobOwnerBusyError: () => Effect.succeed(undefined),
					LineRunUnavailableError: () => Effect.succeed(undefined),
				}),
			);
		if (accepted !== undefined) return accepted;
	}
	return yield* new OrderUnavailableError({
		productionUid: outcome.productionUid,
	});
}, withOutcomeCascadeFx);
