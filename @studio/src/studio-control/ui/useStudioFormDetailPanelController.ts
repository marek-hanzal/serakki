import { useCallback, useContext, useId, useLayoutEffect, useRef } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioFormPanelScopeContext } from "~studio/studio-control/ui/StudioFormPanelScopeContext";

export namespace useStudioFormDetailPanelController {
	export interface Props {
		readonly title: string;
		readonly selectionKey: string | number;
		readonly initialOpen?: boolean;
		readonly focusAttempt?: number;
	}
	export interface Output {
		readonly scope: StudioFormPanelsContext.Slot | undefined;
		readonly openFn: () => boolean;
		readonly completeFn: () => void;
		readonly target: HTMLDivElement | undefined;
		readonly visible: boolean;
	}
}

/** One directly bound field opens one visit, sharing the collection rail and admission rules. */
export const useStudioFormDetailPanelController = ({
	title,
	selectionKey,
	initialOpen = false,
	focusAttempt,
}: useStudioFormDetailPanelController.Props): useStudioFormDetailPanelController.Output => {
	const panels = useContext(StudioFormPanelsContext);
	const parent = useContext(StudioFormPanelScopeContext);
	if (panels === undefined) throw new Error("A detail panel requires a form panel workspace.");
	const router = useRouter();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const navigation = useStudioShellNavigation();
	const id = useId();
	const depth = (parent?.depth ?? 0) + 1;
	const { navigateFn, isCurrentFn, retireFn, completeExitFn } = panels;
	const openFn = useCallback(() => {
		if (router.state.location !== source || !navigation.canNavigateFn() || !isCurrentFn(parent))
			return false;
		return navigateFn(id, depth, parent, "detail", {
			list: title,
			entry: title,
		});
	}, [
		router,
		source,
		navigation,
		isCurrentFn,
		parent,
		navigateFn,
		id,
		depth,
		title,
	]);
	const scope = panels.active.find((slot) => slot.panelId === id);
	const initialized = useRef(false);
	useLayoutEffect(() => {
		if (!initialized.current && initialOpen && openFn()) initialized.current = true;
	}, [
		initialOpen,
		openFn,
	]);
	const lastFocus = useRef<number | undefined>(undefined);
	useLayoutEffect(() => {
		if (focusAttempt === undefined || lastFocus.current === focusAttempt) return;
		// Nested collections may already have focused the invalid entry.
		if (scope !== undefined || openFn()) lastFocus.current = focusAttempt;
	}, [
		focusAttempt,
		scope,
		openFn,
	]);

	const previous = useRef(selectionKey);
	useLayoutEffect(() => {
		if (previous.current !== selectionKey && scope !== undefined) openFn();
		previous.current = selectionKey;
	}, [
		selectionKey,
		scope,
		openFn,
	]);
	useLayoutEffect(
		() => () => retireFn(id),
		[
			retireFn,
			id,
		],
	);
	const completeFn = useCallback(
		() => completeExitFn(id, depth),
		[
			completeExitFn,
			id,
			depth,
		],
	);
	return {
		scope,
		openFn,
		completeFn,
		target: panels.targets.get(depth),
		visible: scope !== undefined || panels.exiting.some((slot) => slot.panelId === id),
	};
};
