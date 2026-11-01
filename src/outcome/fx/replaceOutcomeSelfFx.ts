import { Effect } from "effect";
import { match } from "ts-pattern";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { discardRuntimeStackFx } from "~/game-runtime/fx/discardRuntimeStackFx";
import { createCounterStatesFn } from "~/counter/fn/createCounterStatesFn";

/** Replacement retains exact identity and rooms; authored defaults own the new form's lifecycle. */
export const replaceOutcomeSelfFx = Effect.fn("replaceOutcomeSelfFx")(function* ({
	ownerItemId,
	itemUid,
	runtime,
}: {
	readonly ownerItemId: string;
	readonly itemUid: string;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = runtime.items.find(({ id }) => id === ownerItemId);
	if (owner === undefined)
		return {
			runtime,
			facts: [],
		};
	yield* assertOwnerIdleFx({
		ownerItemId,
		runtime,
	});
	const stateful =
		owner.location.scope !== "board" ||
		Object.hasOwn(runtime.defaultProductionByOwnerItemId, owner.id) ||
		runtime.items.some(({ location }) =>
			match(location)
				.with(
					{
						scope: "input",
						ownerItemId,
					},
					{
						scope: "delivery",
						phase: "outbound",
						target: {
							ownerItemId,
						},
					},
					() => true,
				)
				.otherwise(() => false),
		);
	if (stateful)
		return yield* new ItemStatefulError({
			itemId: owner.id,
		});
	const item = yield* resolveItemFx({
		itemUid,
	});
	const replacement = yield* createRuntimeItemFx({
		id: owner.id,
		item,
		location: owner.location,
	});
	const discarded = yield* discardRuntimeStackFx({
		ownerItemId,
		runtime,
	});
	return {
		facts: discarded.events,
		runtime: {
			...discarded.runtime,
			items: discarded.runtime.items.map((candidate) =>
				candidate.id === owner.id
					? {
							...replacement,
							counters: createCounterStatesFn(item.counters ?? [], {
								definitions: owner.item.counters ?? [],
								states: owner.counters,
							}),
							mergeSequence: owner.mergeSequence,
							reactionSequence: owner.reactionSequence,
							inventories: owner.inventories,
							movementHoldId: owner.movementHoldId,
						}
					: candidate,
			),
		},
	};
});
