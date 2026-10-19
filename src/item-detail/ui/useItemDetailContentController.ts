import { useIsPresent } from "motion/react";
import { useLayoutEffect, useRef, type RefObject } from "react";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export namespace useItemDetailContentController {
	export interface Props {
		readonly ui: ItemSchema.Type["ui"] | undefined;
		readonly disabled: boolean;
	}

	export interface Output {
		readonly contentRef: RefObject<HTMLDivElement | null>;
		readonly present: boolean;
		readonly disabled: boolean;
	}
}

/** The keyed content owns initial alignment; closing or retained outgoing DOM cannot move its panel. */
export const useItemDetailContentController = ({
	ui,
	disabled,
}: useItemDetailContentController.Props): useItemDetailContentController.Output => {
	const present = useIsPresent();
	const active = present && !disabled;
	const contentRef = useRef<HTMLDivElement>(null);
	// Abandoning a replacement can re-enable this same DOM; preserve its manually chosen scroll.
	const alignedRef = useRef(false);
	useLayoutEffect(() => {
		if (ui !== "default") {
			alignedRef.current = false;
			return;
		}
		if (!active || alignedRef.current) return;
		alignedRef.current = true;
		const content = contentRef.current;
		const panel = content?.parentElement;
		const lines = content?.querySelector<HTMLElement>('[data-ui="ItemLines"]');
		if (panel === null || panel === undefined || lines === null || lines === undefined) return;
		panel.scrollTop += lines.getBoundingClientRect().top - panel.getBoundingClientRect().top;
	}, [
		active,
		ui,
	]);
	return {
		contentRef,
		present,
		disabled: !active,
	};
};
