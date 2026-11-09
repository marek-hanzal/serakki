import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";

/** Validates the complete material cohort before destructive cleanup in one atomic draft. */
export const applyLineInputsFx = Effect.fnUntraced(function* ({
	input,
	ownerItemId,
	productionUid,
	runtime,
}: {
	readonly input: readonly InputRun.Plan[];
	readonly ownerItemId: IdSchema.Type;
	readonly productionUid: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const facts: EngineFact[] = [];
	if (input.length === 0)
		return {
			runtime,
			facts,
		};
	// Validate the complete disjoint cohort before any Inventory tree is destroyed.
	const claimed = new Set<string>();
	let firstMaterial: RuntimeItemSchema.Type | undefined;
	for (const [inputIndex, plan] of input.entries()) {
		for (const { itemId } of plan.item) {
			const item = runtime.items.find(({ id }) => id === itemId);
			if (claimed.has(itemId) || item === undefined || !isItemAvailableFn(item))
				return yield* new InputRunPlanInvalidError({
					ownerItemId,
					productionUid,
					inputIndex,
					itemId,
				});
			claimed.add(itemId);
			firstMaterial ??= item;
		}
	}
	let draft = runtime;
	for (const [inputIndex, plan] of input.entries()) {
		for (const { itemId } of plan.item) {
			const item =
				draft === runtime ? firstMaterial : draft.items.find(({ id }) => id === itemId);
			if (item === undefined)
				return yield* new InputRunPlanInvalidError({
					ownerItemId,
					productionUid,
					inputIndex,
					itemId,
				});
			const removed = yield* forceRemoveRuntimeItemFx({
				item,
				origin: item.location,
				runtime: draft,
			});
			draft = removed.runtime;
			for (const fact of removed.facts) facts.push(fact);
			facts.push({
				type: "item:consumed",
				space: item.location.space,
				sourceItemId: item.id,
				ownerItemId,
				itemUid: item.item.uid,
				sourceLocation: item.location,
			});
		}
	}
	return {
		runtime: draft,
		facts,
	};
});
