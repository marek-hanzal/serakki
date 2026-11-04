import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

interface Visit {
	readonly panelId: string;
	readonly depth: 1 | 2;
}

export namespace useStudioFormPanelsController {
	export interface Output {
		readonly context: StudioFormPanelsContext.Value;
		readonly railRef: RefObject<HTMLDivElement | null>;
		readonly retainChild: boolean;
		readonly setTargetFn: (target: HTMLDivElement | null) => void;
		readonly setChildTargetFn: (target: HTMLDivElement | null) => void;
	}
}

/** Owns pane geometry and exact visit retirement; drafts and content stay with the control. */
export const useStudioFormPanelsController = (): useStudioFormPanelsController.Output => {
	const [visit, setVisitFn] = useState<Visit>();
	const visitRef = useRef<Visit | undefined>(undefined);
	const [retainChild, setRetainChildFn] = useState(false);
	const [exitingPanelId, setExitingPanelIdFn] = useState<string>();
	const [target, setTargetFn] = useState<HTMLDivElement | null>(null);
	const [childTarget, setChildTargetFn] = useState<HTMLDivElement | null>(null);
	const railRef = useRef<HTMLDivElement | null>(null);
	const navigateFn = useCallback((panelId: string, depth: 0 | 1 | 2) => {
		if (depth === 0 && visitRef.current?.panelId !== panelId) return;
		const leavingChild = visitRef.current?.depth === 2 && depth !== 2;
		if (depth === 2) setExitingPanelIdFn(undefined);
		else if (leavingChild) setExitingPanelIdFn(visitRef.current?.panelId);
		const next =
			depth === 0
				? undefined
				: {
						panelId,
						depth,
					};
		visitRef.current = next;
		setVisitFn(next);
		// Retain geometry before the commit; perform both directions of scrolling after it.
		setRetainChildFn(depth !== 2 && (railRef.current?.scrollLeft ?? 0) > 1);
	}, []);
	const retireFn = useCallback(
		(panelId: string) => {
			navigateFn(panelId, 0);
			// An unmounted collection has no outgoing content left to complete a fade.
			setExitingPanelIdFn((current) => (current === panelId ? undefined : current));
		},
		[
			navigateFn,
		],
	);
	const completeChildExitFn = useCallback((panelId: string) => {
		setExitingPanelIdFn((current) => (current === panelId ? undefined : current));
	}, []);
	useLayoutEffect(() => {
		const rail = railRef.current;
		if (rail === null || rail.clientWidth === 0) return;
		if (visit?.depth === 2) {
			rail.scrollTo({
				left: rail.clientWidth / 2,
				behavior: "smooth",
			});
			return;
		}
		if (rail.scrollLeft <= 1) {
			setRetainChildFn(false);
			return;
		}
		const settleFn = () => {
			if (rail.scrollLeft <= 1) setRetainChildFn(false);
		};
		rail.addEventListener("scrollend", settleFn);
		rail.scrollTo({
			left: 0,
			behavior: "smooth",
		});
		return () => rail.removeEventListener("scrollend", settleFn);
	}, [
		visit,
	]);
	const context = useMemo<StudioFormPanelsContext.Value>(
		() => ({
			activePanelId: visit?.panelId,
			childOpen: visit?.depth === 2,
			exitingPanelId,
			completeChildExitFn,
			target,
			childTarget,
			navigateFn,
			retireFn,
		}),
		[
			visit,
			exitingPanelId,
			completeChildExitFn,
			target,
			childTarget,
			navigateFn,
			retireFn,
		],
	);
	return {
		context,
		railRef,
		retainChild: retainChild || exitingPanelId !== undefined,
		setTargetFn,
		setChildTargetFn,
	};
};
