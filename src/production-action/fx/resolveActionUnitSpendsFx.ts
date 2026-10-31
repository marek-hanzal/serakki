import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";

/** Aggregates current Unit payments in their established concrete payer order. */
export const resolveActionUnitSpendsFx = Effect.fn("resolveActionUnitSpendsFx")(function* ({
	units,
	runtime,
}: {
	readonly units: readonly InputRun.UnitPlan[];
	readonly runtime: RuntimeSchema.Type;
}) {
	const costs = new Map<IdSchema.Type, number>();
	for (const unit of units) costs.set(unit.itemId, (costs.get(unit.itemId) ?? 0) + unit.cost);
	const spends: (InputRun.UnitPlan & {
		readonly depletesIdleItem: boolean;
	})[] = [];
	for (const [itemId, cost] of costs) {
		if (cost <= 0)
			return yield* Effect.die(
				new Error(`Unit payer ${itemId} resolved without a positive cost.`),
			);
		const item = yield* readRuntimeItemByIdFx({
			itemId,
			runtime,
		});
		const remainingUnits = readItemRemainingUnitsFn(item);
		if (remainingUnits === undefined || remainingUnits < cost)
			return yield* Effect.die(
				new Error(`Unit payer ${itemId} was applied without sufficient units.`),
			);
		spends.push({
			itemId,
			cost,
			depletesIdleItem:
				remainingUnits === cost && !runtime.jobs.some((job) => job.ownerItemId === itemId),
		});
	}
	return [
		...spends.filter((spend) => spend.depletesIdleItem),
		...spends.filter((spend) => !spend.depletesIdleItem),
	].map(
		({ itemId, cost }): InputRun.UnitPlan => ({
			itemId,
			cost,
		}),
	);
});
