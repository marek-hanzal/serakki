import { useIsPresent } from "motion/react";
import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { IdSchema } from "~/game-value/schema/IdSchema";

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
		readonly present: boolean;
		readonly disabled: boolean;
		readonly canSubmitFn: (ownerItemId: IdSchema.Type) => boolean;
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
	const present = useIsPresent();
	const active = present && !disabled;
	const { isTargetCurrentFn } = useItemDetailControl();
	const canSubmitFn = useCallback(
		(ownerItemId: IdSchema.Type) =>
			active &&
			target.kind === "runtime" &&
			target.removal === undefined &&
			target.itemId === ownerItemId &&
			isTargetCurrentFn(target, generation),
		[
			active,
			target,
			generation,
			isTargetCurrentFn,
		],
	);
	const contentRef = useRef<HTMLDivElement>(null);
	// Abandoning a replacement can re-enable this same DOM; preserve its manually chosen scroll.
	const initializedRef = useRef(false);
	const targetKey = `${target.kind}:${target.kind === "runtime" ? target.itemId : target.itemUid}`;
	const preserveScroll = target.kind === "runtime" && target.preserveScroll === true;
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
		// Lines share the positioned Default host; native offsets exclude transient row layout transforms.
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
		present,
		disabled: !active,
		canSubmitFn,
	};
};
