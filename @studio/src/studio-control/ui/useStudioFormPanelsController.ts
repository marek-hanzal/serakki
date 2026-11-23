import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

export namespace useStudioFormPanelsController {
	export interface Props {
		readonly title: string;
	}
	export interface Output {
		readonly context: StudioFormPanelsContext.Value;
		readonly railRef: RefObject<HTMLDivElement | null>;
		readonly deepestDepth: number;
		readonly setTargetFn: (depth: number, target: HTMLDivElement | null) => void;
	}
}

/** One flat rail follows arbitrary nested visits; a closed visit leaves the rail at once. */
export const useStudioFormPanelsController = ({
	title,
}: useStudioFormPanelsController.Props): useStudioFormPanelsController.Output => {
	const [active, setActiveFn] = useState<readonly StudioFormPanelsContext.Slot[]>([]);
	const activeRef = useRef(active);
	const [scrollRequest, setScrollRequestFn] = useState(0);
	const [targets, setTargetsFn] = useState<ReadonlyMap<number, HTMLDivElement>>(new Map());
	const railRef = useRef<HTMLDivElement | null>(null);
	const isCurrentFn = useCallback(
		(slot: StudioFormPanelsContext.Slot | undefined) =>
			slot === undefined || activeRef.current.includes(slot),
		[],
	);
	const replaceVisitFn = useCallback((next: readonly StudioFormPanelsContext.Slot[]) => {
		activeRef.current = next;
		setActiveFn(next);
	}, []);
	const navigateFn = useCallback<StudioFormPanelsContext.Value["navigateFn"]>(
		(panelId, listDepth, parent, destination, labels) => {
			if (
				parent !== undefined &&
				activeRef.current.find((slot) => slot.depth === parent.depth) !== parent
			)
				return false;
			if (parent === undefined && listDepth > 1) return false;
			const next = activeRef.current.filter((slot) => slot.depth < listDepth);
			if (listDepth > 0)
				next.push({
					panelId,
					depth: listDepth,
					kind: destination === "detail" ? "entry" : "list",
					label: destination === "detail" ? labels.entry : labels.list,
				});
			if (destination === "entry")
				next.push({
					panelId,
					depth: listDepth + 1,
					kind: "entry",
					label: labels.entry,
				});
			replaceVisitFn(next);
			setScrollRequestFn((current) => current + 1);
			return true;
		},
		[
			replaceVisitFn,
		],
	);
	const returnToFn = useCallback(
		(
			origin: StudioFormPanelsContext.Slot,
			target: StudioFormPanelsContext.Slot | undefined,
		) => {
			if (!isCurrentFn(origin) || !isCurrentFn(target)) return;
			replaceVisitFn(activeRef.current.filter((slot) => slot.depth <= (target?.depth ?? 0)));
			setScrollRequestFn((current) => current + 1);
		},
		[
			isCurrentFn,
			replaceVisitFn,
		],
	);
	// Indexed callbacks must refresh after reorder without closing their mounted editors.
	const rebaseFn = useCallback(
		(origin: StudioFormPanelsContext.Slot) => {
			if (!isCurrentFn(origin)) return false;
			replaceVisitFn(
				activeRef.current.map((slot) =>
					slot.depth < origin.depth
						? slot
						: {
								...slot,
							},
				),
			);
			return true;
		},
		[
			isCurrentFn,
			replaceVisitFn,
		],
	);
	const retireFn = useCallback(
		(panelId: string) => {
			const first = activeRef.current.find((slot) => slot.panelId === panelId);
			if (first !== undefined)
				replaceVisitFn(activeRef.current.filter((slot) => slot.depth < first.depth));
		},
		[
			replaceVisitFn,
		],
	);
	const setTargetFn = useCallback((depth: number, target: HTMLDivElement | null) => {
		setTargetsFn((current) => {
			if (current.get(depth) === (target ?? undefined)) return current;
			const next = new Map(current);
			if (target === null) next.delete(depth);
			else next.set(depth, target);
			return next;
		});
	}, []);
	const deepestDepth = active.length;
	useLayoutEffect(() => {
		const rail = railRef.current;
		if (rail === null || rail.clientWidth === 0) return;
		const left = (Math.max(0, deepestDepth - 1) * rail.clientWidth) / 2;
		if (Math.abs(rail.scrollLeft - left) <= 1) return;
		rail.scrollTo({
			left,
			behavior: "smooth",
		});
	}, [
		deepestDepth,
		scrollRequest,
	]);
	const context = useMemo<StudioFormPanelsContext.Value>(
		() => ({
			title,
			active,
			targets,
			isCurrentFn,
			navigateFn,
			returnToFn,
			rebaseFn,
			retireFn,
		}),
		[
			title,
			active,
			targets,
			isCurrentFn,
			navigateFn,
			returnToFn,
			rebaseFn,
			retireFn,
		],
	);
	return {
		context,
		railRef,
		deepestDepth,
		setTargetFn,
	};
};
