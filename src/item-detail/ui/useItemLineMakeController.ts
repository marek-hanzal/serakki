import { useContext, useLayoutEffect, useMemo } from "react";

import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useItemProductionEnqueue } from "~/item-detail/ui/useItemProductionEnqueue";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemLineMakeController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly disabled: boolean;
	}
	export interface Output {
		readonly makeFn: () => void;
		readonly pending: boolean;
	}
}

/** Submits one exact line to the canonical queue; admission remains an engine decision. */
export const useItemLineMakeController = ({
	ownerItemId,
	productionUid,
	disabled,
}: useItemLineMakeController.Props): useItemLineMakeController.Output => {
	const intent = useContext(ItemDetailIntentContext);
	const { enqueueFn, pending } = useItemProductionEnqueue({
		ownerItemId,
		selection: {
			kind: "production",
			productionUid,
		},
	});
	// Input retirement never changes the accepted exact-line command's settlement owner.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			enqueueFn,
			disabled,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	return {
		makeFn: () => {
			if (!admission.active || disabled || ownerItemId === undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					productionUid,
				})
			)
				return;
			enqueueFn(intent.origin);
		},
		pending,
	};
};
