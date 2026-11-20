import { useCallback, type Ref, type RefCallback } from "react";

import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

export namespace useScrollableController {
	export interface Props {
		readonly ref?: Ref<HTMLElement>;
		readonly axis?: "vertical" | "horizontal" | "both" | "none";
		/** Horizontal surfaces opt in; vertical/both surfaces retain both vertical edges by default. */
		readonly fade?: "top" | "bottom" | "left" | "right" | "both" | "none";
	}

	export interface Output {
		readonly attachScrollableFn: RefCallback<HTMLElement>;
	}
}

/** Native geometry owns the edge projection, including virtual lists' total-height spacers. */
export const useScrollableController = ({
	ref,
	axis = "vertical",
	fade = axis === "horizontal" ? "none" : "both",
}: useScrollableController.Props): useScrollableController.Output => {
	const attachScrollableFn = useCallback(
		(element: HTMLElement | null) => {
			const releaseRefFn = typeof ref === "function" ? ref(element) : undefined;
			if (ref && typeof ref !== "function") ref.current = element;
			if (!element) return;
			let active = true;
			const measureEdgesFn = () => {
				if (!active) return;
				const remainingY = element.scrollHeight - element.clientHeight;
				const remainingX = element.scrollWidth - element.clientWidth;
				const vertical = axis === "vertical" || axis === "both";
				const horizontal = axis === "horizontal";
				const { "data-ui": _dataUi, ...edges } = readDataUiFn({
					dataUi: "Scrollable",
					state: {
						fadeTop:
							vertical &&
							(fade === "top" || fade === "both") &&
							remainingY > 1 &&
							element.scrollTop > 1,
						fadeBottom:
							vertical &&
							(fade === "bottom" || fade === "both") &&
							remainingY > 1 &&
							remainingY - element.scrollTop > 1,
						fadeLeft:
							horizontal &&
							(fade === "left" || fade === "both") &&
							remainingX > 1 &&
							element.scrollLeft > 1,
						fadeRight:
							horizontal &&
							(fade === "right" || fade === "both") &&
							remainingX > 1 &&
							remainingX - element.scrollLeft > 1,
					},
				});
				for (const [name, value] of Object.entries(edges)) {
					if (value !== undefined && element.getAttribute(name) !== String(value))
						element.setAttribute(name, String(value));
				}
			};
			const resizeObserver =
				axis !== "none" && fade !== "none" && typeof ResizeObserver !== "undefined"
					? new ResizeObserver(measureEdgesFn)
					: undefined;
			// A fixed viewport does not resize when its content or virtual spacer grows.
			const observeContentFn = () => {
				resizeObserver?.disconnect();
				resizeObserver?.observe(element);
				for (const child of element.children) resizeObserver?.observe(child);
			};
			const mutationObserver =
				axis !== "none" && fade !== "none"
					? new MutationObserver((records) => {
							if (
								records.some(
									(record) =>
										record.type === "childList" && record.target === element,
								)
							)
								observeContentFn();
							measureEdgesFn();
						})
					: undefined;
			if (mutationObserver) {
				observeContentFn();
				mutationObserver.observe(element, {
					childList: true,
					subtree: true,
					characterData: true,
					attributes: true,
					// Exclude our own projection and unrelated UI attributes.
					attributeFilter: [
						"style",
						"class",
						"hidden",
						"open",
					],
				});
				element.addEventListener("scroll", measureEdgesFn, {
					passive: true,
				});
				element.addEventListener("load", measureEdgesFn, true);
				measureEdgesFn();
			}
			return () => {
				active = false;
				resizeObserver?.disconnect();
				mutationObserver?.disconnect();
				element.removeEventListener("scroll", measureEdgesFn);
				element.removeEventListener("load", measureEdgesFn, true);
				element.removeAttribute("data-ui-fade-top");
				element.removeAttribute("data-ui-fade-bottom");
				element.removeAttribute("data-ui-fade-left");
				element.removeAttribute("data-ui-fade-right");
				if (typeof releaseRefFn === "function") releaseRefFn();
				else if (typeof ref === "function") ref(null);
				else if (ref) ref.current = null;
			};
		},
		[
			axis,
			fade,
			ref,
		],
	);
	return {
		attachScrollableFn,
	};
};
