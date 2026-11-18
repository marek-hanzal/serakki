import type { ReactNode } from "react";
import { useStudioVirtualCollectionController } from "./useStudioVirtualCollectionController";

interface StudioVirtualCollectionProps<T> extends useStudioVirtualCollectionController.Props<T> {
	readonly renderItemFn: (item: T) => ReactNode;
}

/** Mounts only visible collection rows inside the existing Studio page scroll owner. */
export const StudioVirtualCollection = <T,>({
	items,
	itemKeyFn,
	renderItemFn,
	estimatedRowHeight,
	gapRem,
	minColumnWidthRem,
}: StudioVirtualCollectionProps<T>) => {
	const { collectionRefFn, measureRowFn, columns, gap, margin, height, rows } =
		useStudioVirtualCollectionController({
			items,
			itemKeyFn,
			estimatedRowHeight,
			gapRem,
			minColumnWidthRem,
		});
	return (
		<div
			ref={collectionRefFn}
			className="relative min-w-0"
			data-ui="StudioVirtualCollection"
			style={{
				height,
			}}
		>
			{rows.map((row) => (
				<div
					key={row.key}
					ref={measureRowFn}
					data-index={row.index}
					className="absolute left-0 top-0 grid w-full min-w-0"
					style={{
						gap,
						gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
						transform: `translateY(${row.start - margin}px)`,
					}}
				>
					{items.slice(row.index * columns, (row.index + 1) * columns).map((item) => (
						<div
							key={itemKeyFn(item)}
							className="grid min-w-0"
						>
							{renderItemFn(item)}
						</div>
					))}
				</div>
			))}
		</div>
	);
};
