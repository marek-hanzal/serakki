import type { ReactNode } from "react";
import { useEditorVirtualCollectionController } from "./useEditorVirtualCollectionController";

interface EditorVirtualCollectionProps<T> extends useEditorVirtualCollectionController.Props<T> {
	readonly renderItemFn: (item: T) => ReactNode;
}

/** Mounts only visible collection rows inside the existing Editor page scroll owner. */
export const EditorVirtualCollection = <T,>({
	items,
	itemKeyFn,
	renderItemFn,
	estimatedRowHeight,
	gapRem,
	minColumnWidthRem,
}: EditorVirtualCollectionProps<T>) => {
	const { collectionRefFn, measureRowFn, columns, gap, margin, height, rows } =
		useEditorVirtualCollectionController({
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
			data-ui="EditorVirtualCollection"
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
