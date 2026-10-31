import { Effect, Option } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { LineExecutionNotFoundError } from "~/line-execution/error/LineExecutionNotFoundError";
import { narrowLineOwnerItemFn } from "~/line-execution/fn/narrowLineOwnerItemFn";
import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace setLineSelectionFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly selection: "default";
		readonly productionUid: IdSchema.Type | null;
	}
}

/** Changes the owner's manual default without touching already accepted work. */
export const setLineSelectionFx = Effect.fn("setLineSelectionFx")(function* ({
	ownerItemId,
	productionUid,
}: setLineSelectionFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = runtime.items.find((item) => item.id === ownerItemId);
			if (owner === undefined)
				return yield* Effect.fail(
					new ItemNotFoundError({
						itemId: ownerItemId,
					}),
				);
			const ownerItem = Option.getOrUndefined(narrowLineOwnerItemFn(owner.item));
			if (ownerItem === undefined)
				return yield* Effect.fail(
					new ItemNotFoundError({
						itemId: ownerItemId,
					}),
				);
			if (
				productionUid !== null &&
				!ownerItem.production?.lines.some((production) => production.uid === productionUid)
			)
				return yield* Effect.fail(
					new LineExecutionNotFoundError({
						itemId: ownerItemId,
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: productionUid,
						}),
					}),
				);

			if (runtime.defaultProductionByOwnerItemId[ownerItemId] === productionUid)
				return [
					{
						ownerItemId,
						selection: "default",
						productionUid,
					},
					runtime,
				] as const;
			return [
				{
					ownerItemId,
					selection: "default",
					productionUid,
				},
				{
					...runtime,
					defaultProductionByOwnerItemId: {
						...runtime.defaultProductionByOwnerItemId,
						[ownerItemId]: productionUid,
					},
				},
			] as const;
		}),
	);
});
