import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useState } from "react";

export namespace useStudioVirtualCollectionController {
	export interface Props<T> {
		readonly items: ReadonlyArray<T>;
		readonly itemKeyFn: (item: T) => string | number;
		readonly estimatedRowHeight: number;
		readonly gapRem: number;
		readonly minColumnWidthRem?: number;
	}
	export interface Output {
		readonly collectionRefFn: (element: HTMLDivElement | null) => void;
		readonly measureRowFn: (element: Element | null) => void;
		readonly columns: number;
		readonly gap: number;
		readonly margin: number;
		readonly height: number;
		readonly rows: readonly VirtualItem[];
	}
}

/** Binds measured collection geometry and visible rows to the mounted Studio page's scroll lifetime. */
export const useStudioVirtualCollectionController = <T>({
	items,
	itemKeyFn,
	estimatedRowHeight,
	gapRem,
	minColumnWidthRem,
}: useStudioVirtualCollectionController.Props<T>): useStudioVirtualCollectionController.Output => {
	const [element, setElementFn] = useState<HTMLDivElement | null>(null);
	const [geometry, setGeometryFn] = useState({
		columns: 1,
		gap: 0,
		margin: 0,
	});
	const scrollElement =
		element?.closest<HTMLDivElement>(
			'[data-ui="StudioSectionPage"][data-ui-content-mode="scroll"]',
		) ?? null;
	const getScrollElementFn = useCallback(
		() => scrollElement,
		[
			scrollElement,
		],
	);
	useLayoutEffect(() => {
		if (element === null || scrollElement === null) return;
		const measureFn = () => {
			const rem =
				Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
			const gap = gapRem * rem;
			const columns =
				minColumnWidthRem === undefined
					? 1
					: Math.max(
							1,
							Math.floor(
								(element.clientWidth + gap) / (minColumnWidthRem * rem + gap),
							),
						);
			const margin =
				element.getBoundingClientRect().top -
				scrollElement.getBoundingClientRect().top +
				scrollElement.scrollTop;
			setGeometryFn((current) =>
				current.columns === columns && current.gap === gap && current.margin === margin
					? current
					: {
							columns,
							gap,
							margin,
						},
			);
		};
		measureFn();
		const observer = new ResizeObserver(measureFn);
		observer.observe(element);
		observer.observe(scrollElement);
		// Alerts above a catalog can change its offset without changing the viewport.
		const content = element.closest('[data-ui="StudioSectionPageContent"]');
		if (content !== null) observer.observe(content);
		return () => observer.disconnect();
	}, [
		element,
		scrollElement,
		gapRem,
		minColumnWidthRem,
	]);
	const { columns, gap, margin } = geometry;
	const getRowKeyFn = useCallback(
		(index: number) => {
			const item = items[index * columns];
			return item === undefined ? index : `${columns}:${itemKeyFn(item)}`;
		},
		[
			items,
			columns,
			itemKeyFn,
		],
	);
	const estimateSizeFn = useCallback(
		() => estimatedRowHeight,
		[
			estimatedRowHeight,
		],
	);
	const virtualizer = useVirtualizer({
		count: Math.ceil(items.length / columns),
		getScrollElement: getScrollElementFn,
		getItemKey: getRowKeyFn,
		estimateSize: estimateSizeFn,
		gap,
		scrollMargin: margin,
		overscan: 3,
	});
	return {
		collectionRefFn: setElementFn,
		measureRowFn: virtualizer.measureElement,
		columns,
		gap,
		margin,
		height: virtualizer.getTotalSize(),
		rows: virtualizer.getVirtualItems(),
	};
};
