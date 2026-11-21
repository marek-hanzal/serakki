import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useItemProductionStart } from "~/item-detail/ui/useItemProductionStart";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace useItemLineMakeController {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly disabled: boolean;
		/** An Action's sole recipe runs one Job at a time; the live projection re-checks it at submit. */
		readonly exclusive?: boolean;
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
	exclusive = false,
}: useItemLineMakeController.Props): useItemLineMakeController.Output => {
	const game = useGameEngine();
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
			if (exclusive && game.getViewFn().view.detail?.activeJob !== undefined) return;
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
