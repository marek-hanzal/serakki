import { createElement, type ComponentPropsWithRef } from "react";
import { twMerge } from "tailwind-merge";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useScrollableController } from "~/primitive/ui/useScrollableController";

type ScrollableTag = "div" | "main" | "section" | "nav" | "span" | "ul" | "p";

/** Keeps refs, restoration and virtualizers on the same native scroller. */
export const Scrollable = <Tag extends ScrollableTag = "div">({
	as,
	axis = "vertical",
	fade,
	className,
	ref,
	...props
}: ComponentPropsWithRef<Tag> &
	useScrollableController.Props & {
		readonly as?: Tag;
	}) => {
	const { attachScrollableFn } = useScrollableController({
		ref,
		axis,
		fade,
	});
	return createElement(as ?? "div", {
		...readDataUiFn({
			dataUi: "Scrollable",
			state: {
				scrollAxis: axis,
			},
		}),
		...props,
		ref: attachScrollableFn,
		className: twMerge(
			"min-h-0 min-w-0 data-[ui-scroll-axis=vertical]:overflow-y-auto data-[ui-scroll-axis=horizontal]:overflow-x-auto data-[ui-scroll-axis=both]:overflow-auto data-[ui-scroll-axis=vertical]:overscroll-y-contain data-[ui-scroll-axis=horizontal]:overscroll-x-contain data-[ui-scroll-axis=both]:overscroll-contain",
			className,
		),
	});
};
