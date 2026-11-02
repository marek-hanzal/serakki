import { Effect, Option } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import { narrowLineOwnerItemFn } from "~/production-job/fn/narrowLineOwnerItemFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace setLineSelectionFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly selection: "default";
		readonly productionUid: IdSchema.Type | null;
		/** Applies only while this exact Production remains the effective Default. */
		readonly expectedProductionUid?: IdSchema.Type;
	}
}

/** Changes the owner's manual default without touching already accepted work. */
export const setLineSelectionFx = Effect.fn("setLineSelectionFx")(function* ({
	ownerItemId,
	productionUid,
	expectedProductionUid,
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
			const currentProductionUid =
				readEffectiveLineFn({
					ownerItemId,
					ownerItem,
					runtime,
				})?.sourceUid ?? null;
			if (
				expectedProductionUid !== undefined &&
				currentProductionUid !== expectedProductionUid
			)
				return [
					{
						ownerItemId,
						selection: "default",
						productionUid: currentProductionUid,
					},
					runtime,
				] as const;
			if (
				productionUid !== null &&
				!ownerItem.production?.lines.some((production) => production.uid === productionUid)
			)
				return yield* Effect.fail(
					new ItemLineUseNotFoundError({
						itemId: ownerItemId,
						executionUid: readItemLineUseUidFn({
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
