import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { prepareCounterChangeFx } from "~/counter/fx/prepareCounterChangeFx";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Ordered mutations read live Self values; a retired identity never substitutes its successor. */
export const applyCounterChangeFx = Effect.fnUntraced(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.Counter;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const index =
		runtimeItemIndex?.findSlotFn(runtime.items, outcome.itemId, outcome.itemUid) ??
		runtime.items.findIndex(
			(item) => item.id === outcome.itemId && item.item.uid === outcome.itemUid,
		);
	const item = runtime.items[index];
	if (item === undefined)
		return {
			runtime,
			facts: [],
		};
	const prepared = yield* prepareCounterChangeFx({
		item,
		outcome,
	});
	if (prepared.item === item)
		return {
			runtime,
			facts: [],
		};
	const items = runtime.items.slice();
	items[index] = prepared.item;
	runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		runtime: {
			...runtime,
			items,
		},
		facts: prepared.facts,
	};
});
