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
		readonly retainedDepth: number;
		readonly setTargetFn: (depth: number, target: HTMLDivElement | null) => void;
	}
}

/** One flat rail follows arbitrary nested visits, retaining outgoing width through fade and return. */
export const useStudioFormPanelsController = ({
	title,
}: useStudioFormPanelsController.Props): useStudioFormPanelsController.Output => {
	const [active, setActiveFn] = useState<readonly StudioFormPanelsContext.Slot[]>([]);
	const activeRef = useRef(active);
	const [exiting, setExitingFn] = useState<readonly StudioFormPanelsContext.Slot[]>([]);
	const [heldDepth, setHeldDepthFn] = useState(0);
	const [scrollRequest, setScrollRequestFn] = useState(0);
	const [targets, setTargetsFn] = useState<ReadonlyMap<number, HTMLDivElement>>(new Map());
	const railRef = useRef<HTMLDivElement | null>(null);
	const isCurrentFn = useCallback(
		(slot: StudioFormPanelsContext.Slot | undefined) =>
			slot === undefined || activeRef.current.includes(slot),
		[],
	);
	const replaceVisitFn = useCallback((next: readonly StudioFormPanelsContext.Slot[]) => {
		const previous = activeRef.current;
		const removed = previous.filter(
			(slot) =>
				!next.some(
					(entry) =>
						entry.panelId === slot.panelId &&
						entry.depth === slot.depth &&
						entry.kind === slot.kind,
				),
		);
		setExitingFn((current) => [
			...current.filter(
				(slot) =>
					!next.some(
						(entry) => entry.panelId === slot.panelId && entry.depth === slot.depth,
					),
			),
			...removed,
		]);
		activeRef.current = next;
		setActiveFn(next);
		if (next.length < previous.length)
			setHeldDepthFn((current) => Math.max(current, previous.length));
	}, []);
	const navigateFn = useCallback<StudioFormPanelsContext.Value["navigateFn"]>(
		(panelId, listDepth, parent, destination, labels) => {
			if (
				parent !== undefined &&
				activeRef.current.find((slot) => slot.depth === parent.depth) !== parent
			)
				return false;
			if (parent === undefined && listDepth > 1) return false;
			if (
				destination === "closed" &&
				!activeRef.current.some((slot) => slot.panelId === panelId)
			)
				return false;
			const next = activeRef.current.filter((slot) => slot.depth < listDepth);
			if (listDepth > 0 && destination !== "closed")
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
			// An unmounted owner cannot complete a visual exit.
			setExitingFn((current) => current.filter((slot) => slot.panelId !== panelId));
		},
		[
			replaceVisitFn,
		],
	);
	const completeExitFn = useCallback((panelId: string, depth: number) => {
		setExitingFn((current) =>
			current.filter((slot) => slot.panelId !== panelId || slot.depth !== depth),
		);
	}, []);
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
		const settleFn = () => {
			if (activeRef.current.length === deepestDepth && Math.abs(rail.scrollLeft - left) <= 1)
				setHeldDepthFn(0);
		};
		if (Math.abs(rail.scrollLeft - left) <= 1) {
			settleFn();
			return;
		}
		rail.addEventListener("scroll", settleFn, {
			passive: true,
		});
		rail.scrollTo({
			left,
			behavior: "smooth",
		});
		return () => rail.removeEventListener("scroll", settleFn);
	}, [
		deepestDepth,
		scrollRequest,
	]);
	const context = useMemo<StudioFormPanelsContext.Value>(
		() => ({
			title,
			active,
			exiting,
			targets,
			isCurrentFn,
			navigateFn,
			returnToFn,
			rebaseFn,
			retireFn,
			completeExitFn,
		}),
		[
			title,
			active,
			exiting,
			targets,
			isCurrentFn,
			navigateFn,
			returnToFn,
			rebaseFn,
			retireFn,
			completeExitFn,
		],
	);
	return {
		context,
		railRef,
		deepestDepth,
		retainedDepth: Math.max(heldDepth, ...exiting.map((slot) => slot.depth), 0),
		setTargetFn,
	};
};
