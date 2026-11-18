import {
	autoUpdate,
	flip,
	offset,
	shift,
	size,
	useFloating,
	type OffsetOptions,
	type Placement,
	type UseFloatingReturn,
} from "@floating-ui/react";

export namespace useViewportFloating {
	export interface Props {
		readonly open: boolean;
		readonly onOpenChangeFn: (open: boolean) => void;
		readonly placement: Placement;
		readonly offset: OffsetOptions;
	}
}

/** Body portals fit the viewport independently of their trigger's clipped containers. */
export const useViewportFloating = ({
	open,
	onOpenChangeFn,
	placement,
	offset: distance,
}: useViewportFloating.Props): UseFloatingReturn =>
	useFloating({
		open,
		onOpenChange: onOpenChangeFn,
		placement,
		strategy: "fixed",
		middleware: [
			offset(distance),
			flip({
				boundary: [],
				padding: 8,
			}),
			shift({
				boundary: [],
				padding: 8,
			}),
			size({
				boundary: [],
				padding: 8,
				apply: ({ availableHeight, elements }) => {
					elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
				},
			}),
		],
		whileElementsMounted: autoUpdate,
	});
