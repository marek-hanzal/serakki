import { Effect, Option } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { ItemUnitsUnavailableError } from "~/production-action/error/ItemUnitsUnavailableError";
import { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Changes one Unit value; the caller decides when reaching zero is settled. */
export const spendActionUnitValueFx = Effect.fn("spendActionUnitValueFx")(function* ({
	cost,
	itemId,
	runtime,
}: {
	readonly cost: PositiveIntegerSchema.Type;
	readonly itemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItem = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	const item = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeItem));
	if (item === undefined)
		return yield* Effect.fail(
			new ItemNotOnGridError({
				itemId: runtimeItem.id,
				location: runtimeItem.location,
			}),
		);
	const remainingUnits = readItemRemainingUnitsFn(item);
	if (remainingUnits === undefined || remainingUnits < cost)
		return yield* Effect.fail(
			new ItemUnitsUnavailableError({
				itemId: item.id,
				cost,
				remainingUnits: remainingUnits ?? 0,
			}),
		);
	const resultingUnits = remainingUnits - cost;
	const spentItem = yield* reviseRuntimeItemFx({
		item: {
			...item,
			remainingUnits: resultingUnits,
		} satisfies RuntimeItemSchema.Type,
	});
	const depleted = remainingUnits > 0 && resultingUnits === 0;
	return {
		depleted,
		facts: [
			{
				type: GameEventEnumSchema.enum.ItemUnitSpent,
				itemId: item.id,
				itemUid: item.item.uid,
				location: item.location,
				previousUnits: remainingUnits,
				resultingUnits,
			} satisfies GameEventSchema.Type,
			...(depleted
				? [
						{
							type: GameEventEnumSchema.enum.ItemDepleted,
							itemId: item.id,
							itemUid: item.item.uid,
							location: item.location,
						} satisfies GameEventSchema.Type,
					]
				: []),
		],
		runtime: {
			...runtime,
			items: runtime.items.map((candidate) =>
				candidate.id === item.id ? spentItem : candidate,
			),
		},
	};
});
