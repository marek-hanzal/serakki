import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { prepareCounterChangeFx } from "~/counter/fx/prepareCounterChangeFx";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Counter-only runs retain ordered live values, then pin one immutable Item array. */
export const applyCounterChangesFx = Effect.fnUntraced(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: readonly ResolvedOutcome.Counter[];
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	let items = runtime.items;
	const effects: EngineFact.AppliedOutcome.Counter[] = [];
	for (const change of outcome) {
		// Counter writes preserve layout. Resolve only the pinned input, never scratch.
		const index =
			runtimeItemIndex?.findSlotFn(runtime.items, change.itemId, change.itemUid) ??
			runtime.items.findIndex(
				(item) => item.id === change.itemId && item.item.uid === change.itemUid,
			);
		const item = items[index];
		if (item === undefined) continue;
		const prepared = yield* prepareCounterChangeFx({
			item,
			outcome: change,
		});
		if (prepared.item === item) continue;
		if (items === runtime.items) items = runtime.items.slice();
		items[index] = prepared.item;
		effects.push({
			type: "counter",
			facts: prepared.facts,
		});
	}
	if (items === runtime.items)
		return {
			runtime,
			effects,
		};
	runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		runtime: {
			...runtime,
			items,
		},
		effects,
	};
});
