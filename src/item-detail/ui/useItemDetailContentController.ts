import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { isMatching, match } from "ts-pattern";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";
import { canSubmitItemDetailLineFn } from "~/item-detail/fn/canSubmitItemDetailLineFn";

export namespace useItemDetailContentController {
	export interface Props {
		readonly ui: ItemSchema.Type["ui"] | undefined;
		readonly disabled: boolean;
		readonly target: ItemDetailControl.Target;
		readonly generation: number;
		readonly presentedTargetRef: RefObject<string | undefined>;
	}

	export interface Output {
		readonly contentRef: RefObject<HTMLDivElement | null>;
		readonly disabled: boolean;
		readonly canSubmitFn: (props: readItemLinePresentationFx.Props) => boolean;
	}
}

/** Fresh navigation aligns to Lines below the header; automatic changes keep the native scroll. */
export const useItemDetailContentController = ({
	ui,
	disabled,
	target,
	generation,
	presentedTargetRef,
}: useItemDetailContentController.Props): useItemDetailContentController.Output => {
	const game = useGameEngine();
	const active = !disabled;
	const { isTargetCurrentFn } = useItemDetailControl();
	const canSubmitFn = useCallback(
		(props: readItemLinePresentationFx.Props) => {
			if (!active) return false;
			if (
				!isMatching(
					{
						kind: "runtime",
					},
					target,
				) ||
				target.removedAtSequence !== undefined ||
				target.itemId !== props.ownerItemId
			)
				return false;
			if (!isTargetCurrentFn(target, generation)) return false;
			const detail = game.getViewFn().view.detail;
			if (
				detail?.watchId !== target.watchId ||
				!isMatching(
					{
						kind: "live",
					},
					detail.target,
				) ||
				detail.target.itemId !== props.ownerItemId
			)
				return false;
			return canSubmitItemDetailLineFn({
				detail,
				productionUid: props.productionUid,
				jobId: props.jobId,
			});
		},
		[
			game,
			active,
			target,
			generation,
			isTargetCurrentFn,
		],
	);
	const contentRef = useRef<HTMLDivElement>(null);
	// Abandoning a replacement can re-enable this same DOM; preserve its manually chosen scroll.
	const initializedRef = useRef(false);
	const { targetKey, preserveScroll } = match(target)
		.with(
			{
				kind: "runtime",
			},
			(target) => ({
				targetKey: `runtime:${target.itemId}`,
				preserveScroll: target.preserveScroll === true,
			}),
		)
		.with(
			{
				kind: "definition",
			},
			(target) => ({
				targetKey: `definition:${target.itemUid}`,
				preserveScroll: false,
			}),
		)
		.exhaustive();
	useLayoutEffect(() => {
		if (!active || ui === undefined || initializedRef.current) return;
		initializedRef.current = true;
		const previousTargetKey = presentedTargetRef.current;
		presentedTargetRef.current = targetKey;
		if (previousTargetKey !== undefined && (preserveScroll || previousTargetKey === targetKey))
			return;
		const content = contentRef.current;
		const panel = content?.parentElement;
		const lines = content?.querySelector<HTMLElement>('[data-ui="ItemLines"]');
		if (!panel || !lines?.querySelector('[data-ui="ItemProductionRow"]')) return;
		const header = content.querySelector<HTMLElement>('[data-ui="ItemDetailHeader"]');
		// Lines share the positioned Production host; native offsets exclude transient row layout transforms.
		panel.scrollTop = lines.offsetTop - (header?.offsetHeight ?? 0);
	}, [
		active,
		ui,
		targetKey,
		preserveScroll,
		presentedTargetRef,
	]);
	return {
		contentRef,
		disabled: !active,
		canSubmitFn,
	};
};
