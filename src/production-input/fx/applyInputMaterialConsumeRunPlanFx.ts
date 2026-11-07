import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { Effect } from "effect";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { readInputRunItemFx } from "~/production-input/fx/readInputRunItemFx";
import type { InputRun } from "~/production-input/type/InputRun";
import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeEventResult } from "~/game-runtime/type/RuntimeEventResult";

export namespace applyInputMaterialConsumeRunPlanFx {
	export interface Props {
		jobId: IdSchema.Type;
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		inputIndex: NonNegativeIntegerSchema.Type;
		plan: InputRun.MaterialPlan;
		runtime: RuntimeSchema.Type;
	}
}

/** Pays exact consume allocations by retiring their identities in the start draft. */
export const applyInputMaterialConsumeRunPlanFx = Effect.fnUntraced(function* ({
	jobId,
	ownerItemId,
	executionUid,
	inputIndex,
	plan,
	runtime,
}: applyInputMaterialConsumeRunPlanFx.Props) {
	return yield* Effect.reduce(
		plan.item,
		(): RuntimeEventResult => ({
			events: [],
			runtime,
		}),
		(state, allocation) =>
			Effect.gen(function* () {
				if (!state.runtime.jobs.some((job) => job.id === jobId)) return state;
				const item = yield* readInputRunItemFx({
					ownerItemId,
					executionUid,
					inputIndex,
					itemId: allocation.itemId,
					runtime: state.runtime,
				});
				const { origin } = yield* readItemPhysicalContextFx({
					item,
					runtime: state.runtime,
				});
				const discardedRuntime = yield* discardRuntimeItemOwnedStateFx({
					ownerItemId: item.id,
					runtime: state.runtime,
				});
				if (!discardedRuntime.runtime.items.some((candidate) => candidate.id === item.id))
					return {
						events: [
							...state.events,
							...discardedRuntime.events,
						],
						runtime: discardedRuntime.runtime,
					};
				const removed = yield* removeRuntimeItemIdentityFx({
					item,
					runtime: discardedRuntime.runtime,
				});
				return {
					events: [
						...state.events,
						...discardedRuntime.events,
						...removed.events,
						{
							type: GameEventEnumSchema.enum.ItemConsumed,
							space: origin.space,
							sourceItemId: item.id,
							itemUid: item.item.uid,
							sourceLocation: item.location,
						} satisfies GameEventSchema.Type,
					],
					runtime: removed.runtime,
				};
			}),
	);
});
