import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import { useCallback, useRef, type RefObject } from "react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export namespace useGroupMembersController {
	export interface Props {
		readonly items: readonly ItemSchema.Type[];
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly virtualized: boolean;
		readonly rows: readonly VirtualItem[];
		readonly height: number;
		readonly measureRowFn: (node: Element | null) => void;
	}
}

/** Member lists own their scroll boundary in both page and nested form layouts. */
export const useGroupMembersController = ({
	items,
}: useGroupMembersController.Props): useGroupMembersController.Output => {
	const hostRef = useRef<HTMLDivElement>(null);
	const virtualized = items.length > 20;
	const getScrollElementFn = useCallback(() => hostRef.current, []);
	const getItemKeyFn = useCallback(
		(index: number) => items[index]?.uid ?? index,
		[
			items,
		],
	);
	const virtualizer = useVirtualizer({
		count: items.length,
		enabled: virtualized,
		getScrollElement: getScrollElementFn,
		getItemKey: getItemKeyFn,
		estimateSize: () => 96,
		initialRect: {
			width: 0,
			height: 480,
		},
		overscan: 3,
	});
	return {
		hostRef,
		virtualized,
		rows: virtualizer.getVirtualItems(),
		height: virtualizer.getTotalSize(),
		measureRowFn: virtualizer.measureElement,
	};
};
