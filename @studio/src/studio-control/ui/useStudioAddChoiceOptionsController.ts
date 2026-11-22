import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";

export namespace useStudioAddChoiceOptionsController {
	export interface Props {
		readonly options: readonly StudioAddChoiceOption[];
		readonly onChooseFn: (option: StudioAddChoiceOption) => void;
		readonly focusShortcuts?: boolean;
	}
	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly virtualized: boolean;
		readonly rows: readonly VirtualItem[];
		readonly height: number;
		readonly measureOptionFn: (node: Element | null) => void;
		readonly keyDownFn: (event: KeyboardEvent<HTMLDivElement>) => void;
	}
}

/** Bounds catalogue mounting in both Add dialog and nested pane; domain owners admit the chosen action. */
export const useStudioAddChoiceOptionsController = ({
	options,
	onChooseFn,
	focusShortcuts = false,
}: useStudioAddChoiceOptionsController.Props): useStudioAddChoiceOptionsController.Output => {
	const hostRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (focusShortcuts)
			hostRef.current?.focus({
				preventScroll: true,
			});
	}, [
		focusShortcuts,
	]);
	const virtualized = options.length > 20;
	const getScrollElementFn = useCallback(() => hostRef.current, []);
	const getOptionKeyFn = useCallback(
		(index: number) => options[index]?.id ?? index,
		[
			options,
		],
	);
	const virtualizer = useVirtualizer({
		count: options.length,
		enabled: virtualized,
		getScrollElement: getScrollElementFn,
		getItemKey: getOptionKeyFn,
		estimateSize: () => 72,
		initialRect: {
			width: 0,
			height: 480,
		},
		gap: 8,
		overscan: 3,
	});
	return {
		hostRef,
		virtualized,
		rows: virtualizer.getVirtualItems(),
		height: virtualizer.getTotalSize(),
		measureOptionFn: virtualizer.measureElement,
		keyDownFn: (event) => {
			if (
				!focusShortcuts ||
				event.defaultPrevented ||
				hasModifierKeyFn(event) ||
				!/^[1-9]$/.test(event.key)
			)
				return;
			event.preventDefault();
			event.stopPropagation();
			if (event.repeat || event.nativeEvent.isComposing) return;
			const option = options[Number(event.key) - 1];
			if (option !== undefined && !option.disabled) onChooseFn(option);
		},
	};
};
