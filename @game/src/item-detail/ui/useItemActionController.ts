import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useItemProductionStart } from "~/item-detail/ui/useItemProductionStart";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace useItemActionController {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly disabled: boolean;
		readonly ready: boolean;
	}

	export interface Output {
		readonly startFn: () => void;
		readonly pending: boolean;
	}
}

/** Submits the sole Action recipe by its exact identity. */
export const useItemActionController = ({
	ownerItemId,
	productionUid,
	disabled,
	ready,
}: useItemActionController.Props): useItemActionController.Output => {
	const game = useGameEngine();
	const intent = useContext(ItemDetailIntentContext);
	const { startFn, pending } = useItemProductionStart({
		ownerItemId,
		productionUid,
	});
	// Retire stale input callbacks independently of an already-admitted Worker mutation.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			startFn,
			productionUid,
			disabled,
			ready,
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
		startFn: () => {
			if (!admission.active || disabled || !ready) return;
			if (game.getViewFn().view.detail?.activeJob !== undefined) return;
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
