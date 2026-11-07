import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useItemProductionEnqueue } from "~/item-detail/ui/useItemProductionEnqueue";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemSimpleDefaultController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly productionUid?: IdSchema.Type;
		readonly disabled: boolean;
		readonly ready: boolean;
	}

	export interface Output {
		readonly startFn: () => void;
		readonly pending: boolean;
	}
}

/** Submits the current effective Default line; engine admission resolves it again on click. */
export const useItemSimpleDefaultController = ({
	ownerItemId,
	productionUid,
	disabled,
	ready,
}: useItemSimpleDefaultController.Props): useItemSimpleDefaultController.Output => {
	const game = useGameEngine();
	const intent = useContext(ItemDetailIntentContext);
	const { enqueueFn, pending } = useItemProductionEnqueue({
		ownerItemId,
		selection: {
			kind: "default",
		},
	});
	// Retire old input callbacks without replacing the accepted command's settlement owner.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			enqueueFn,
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
			if (ownerItemId === undefined || productionUid === undefined) return;
			if (game.getViewFn().view.detail?.activeJob !== undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					productionUid,
					defaultOnly: true,
				})
			)
				return;
			enqueueFn(intent.origin);
		},
		pending,
	};
};
