import { ItemDetailDefault } from "~/item-detail/ui/ItemDetailDefault";
import { ItemDetailSimple } from "~/item-detail/ui/ItemDetailSimple";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { Tx } from "~/translation/ui/Tx";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useLayoutEffect, useRef, useState } from "react";
import { match } from "ts-pattern";

interface ItemDetailSceneProps extends useItemDetailSceneController.Props {
	readonly disabled: boolean;
}

/** Measure unscaled desktop content so resizing never changes its layout or creates scrolling. */
const useItemDetailFit = () => {
	const panelRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const [scale, setScaleFn] = useState(0);
	useLayoutEffect(() => {
		const panel = panelRef.current;
		const content = contentRef.current;
		if (panel === null || content === null) return;
		const measureFn = () => {
			setScaleFn(
				Math.min(
					1,
					panel.clientWidth / Math.max(1, content.offsetWidth, content.scrollWidth),
					panel.clientHeight / Math.max(1, content.offsetHeight, content.scrollHeight),
				),
			);
		};
		const observer = new ResizeObserver(measureFn);
		observer.observe(panel);
		observer.observe(content);
		measureFn();
		return () => observer.disconnect();
	}, []);
	return {
		panelRef,
		contentRef,
		scale,
	};
};

/** Composes the shared item frame and its player-facing sections. */
export const ItemDetailScene = ({ disabled, target }: ItemDetailSceneProps) => {
	const controller = useItemDetailSceneController({
		target,
	});
	const fit = useItemDetailFit();
	const detailContent = match(controller.detail)
		.with(
			{
				ui: "default",
			},
			(detail) => (
				<ItemDetailDefault
					detail={detail}
					disabled={disabled}
					stale={controller.stale}
					target={target}
				/>
			),
		)
		.with(
			{
				ui: "simple",
			},
			(detail) => (
				<ItemDetailSimple
					detail={detail}
					disabled={disabled}
					ownerItemId={target.kind === "runtime" ? target.itemId : undefined}
					stale={controller.stale}
				/>
			),
		)
		.otherwise(() => (
			<h2 className="p-6 text-2xl font-semibold">
				<Tx label="Item unavailable" />
			</h2>
		));
	return (
		<div
			className="flex min-h-0 flex-1 flex-col"
			data-ui="ItemDetailScene"
		>
			<div
				ref={fit.panelRef}
				className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden [container-type:size] transition-opacity duration-300 data-[ui-stale=true]:opacity-45"
				{...readDataUiFn({
					dataUi: "ItemDetailPanel",
					state: {
						interface: controller.detail?.ui,
						stale: controller.stale,
					},
				})}
			>
				<div
					ref={fit.contentRef}
					className="w-[1200px] shrink-0"
					data-ui="ItemDetailContent"
					style={{
						transform: `scale(${fit.scale})`,
					}}
				>
					{detailContent}
				</div>
			</div>
		</div>
	);
};
