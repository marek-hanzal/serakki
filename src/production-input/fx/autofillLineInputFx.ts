import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readBoardItemLineFx } from "~/line-execution/fx/readBoardItemLineFx";
import { isItemProductionAdmissionOpenFn } from "~/line-execution/fn/isItemProductionAdmissionOpenFn";
import { isLineInputClosedFn } from "~/line-execution/fn/isLineInputClosedFn";
import { LineInputClosedError } from "~/line-execution/error/LineInputClosedError";
import { ItemProductionControlUnavailableError } from "~/line-execution/error/ItemProductionControlUnavailableError";
import { readItemMaterialInputFx } from "~/production-input/fx/readItemMaterialInputFx";
import { autofillLineInputsRuntimeFx } from "~/production-input/fx/autofillLineInputsRuntimeFx";

export namespace autofillLineInputFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly inputIndex: number;
	}
}

/** Tops up one material slot through ordinary delivery, without creating production intent. */
export const autofillLineInputFx = Effect.fn("autofillLineInputFx")(function* (
	props: autofillLineInputFx.Props,
) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const { owner } = yield* readBoardItemLineFx({
				...props,
				runtime,
			});
			yield* readItemMaterialInputFx({
				...props,
				item: owner.item,
			});
			if (!isItemProductionAdmissionOpenFn(owner))
				return yield* Effect.fail(
					new ItemProductionControlUnavailableError({
						ownerItemId: owner.id,
						reason: "expired",
					}),
				);
			if (
				isLineInputClosedFn({
					...props,
					runtime,
				})
			)
				return yield* Effect.fail(new LineInputClosedError(props));
			const autofill = yield* autofillLineInputsRuntimeFx({
				...props,
				runtime,
			});
			return [
				autofill.result.scheduledQuantity,
				autofill.runtime,
				autofill.facts,
			] as const;
		}),
	);
});
