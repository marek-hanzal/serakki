import { useContext, useLayoutEffect, useMemo } from "react";

import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useItemProductionStart } from "~/item-detail/ui/useItemProductionStart";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace useItemLineMakeController {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly disabled: boolean;
	}
	export interface Output {
		readonly makeFn: () => void;
		readonly pending: boolean;
	}
}

/** Attempts one exact line start; admission remains an engine decision. */
export const useItemLineMakeController = ({
	ownerItemId,
	productionUid,
	disabled,
}: useItemLineMakeController.Props): useItemLineMakeController.Output => {
	const intent = useContext(ItemDetailIntentContext);
	const { startFn, pending } = useItemProductionStart({
		ownerItemId,
		productionUid,
	});
	// Input retirement never changes the accepted exact-line command's settlement owner.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			startFn,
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
			if (!admission.active || disabled) return;
			if (
				intent?.owner === undefined ||
				!intent.canSubmitFn({
					ownerItemId,
					productionUid,
				})
			)
				return;
			startFn(intent.origin, intent.owner);
		},
		pending,
	};
};
