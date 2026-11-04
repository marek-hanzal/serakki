import { useRouter, useRouterState } from "@tanstack/react-router";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import {
	useCallback,
	useContext,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent,
	type RefObject,
} from "react";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";
import { useFuseSearch } from "~/ui/ui/useFuseSearch";

export namespace useStudioCollectionPanelController {
	export interface Props {
		readonly activeIndex: number | undefined;
		readonly options: readonly StudioSearchOption[];
		readonly appendOptions: readonly ActionMenuOption[] | undefined;
		readonly focusRequest?: useStudioCollectionSelectorController.FocusRequest;
		readonly onSelectFn: (index: number) => void;
	}
	export interface Output {
		readonly open: boolean;
		readonly childOpen: boolean;
		readonly childVisible: boolean;
		readonly completeExitFn: () => void;
		readonly creating: boolean;
		readonly target: HTMLDivElement | null;
		readonly childTarget: HTMLDivElement | null;
		readonly childRef: RefObject<HTMLElement | null>;
		readonly matchingOptions: readonly StudioSearchOption[];
		readonly query: string;
		readonly setQueryFn: (query: string) => void;
		readonly openFn: () => void;
		readonly closeFn: () => void;
		readonly createFn: () => void;
		readonly editFn: (index: number) => void;
		readonly backFn: () => void;
		readonly chooseFn: (option: ActionMenuOption) => void;
		readonly onChoiceKeyDownFn: (event: KeyboardEvent<HTMLElement>) => void;
	}
}

/** Owns one collection's Create/Edit visit and admits a choice once from its current draft. */
export const useStudioCollectionPanelController = ({
	activeIndex,
	options,
	appendOptions,
	focusRequest,
	onSelectFn,
}: useStudioCollectionPanelController.Props): useStudioCollectionPanelController.Output => {
	const router = useRouter();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const navigation = useStudioShellNavigation();
	const canNavigateFn = () => router.state.location === source && navigation.canNavigateFn();
	const panels = useContext(StudioFormPanelsContext);
	if (panels === undefined) throw new Error("Collection panels require a form panel workspace.");
	const {
		activePanelId,
		childOpen: hostChildOpen,
		exitingPanelId,
		completeChildExitFn,
		target,
		childTarget,
		navigateFn,
		retireFn,
	} = panels;
	const panelId = useId();
	const [creating, setCreatingFn] = useState(false);
	const [query, setQueryFn] = useState("");
	const childRef = useRef<HTMLElement | null>(null);
	const chooseRef = useRef<((id: string) => void) | undefined>(undefined);
	const lastFocusAttempt = useRef<number | undefined>(undefined);
	const open = activePanelId === panelId;
	const childOpen = open && hostChildOpen;
	useLayoutEffect(
		() => () => retireFn(panelId),
		[
			retireFn,
			panelId,
		],
	);
	useLayoutEffect(() => {
		if (focusRequest === undefined || lastFocusAttempt.current === focusRequest.attempt) return;
		lastFocusAttempt.current = focusRequest.attempt;
		setCreatingFn(false);
		navigateFn(panelId, 2);
	}, [
		focusRequest?.attempt,
		navigateFn,
		panelId,
	]);
	useLayoutEffect(() => {
		if (childOpen && !creating && activeIndex === undefined) navigateFn(panelId, 1);
	}, [
		childOpen,
		creating,
		activeIndex,
		navigateFn,
		panelId,
	]);
	useLayoutEffect(() => {
		if (!childOpen || !creating) return;
		chooseRef.current = (id) => {
			const option = appendOptions?.find((option) => option.id === id);
			if (
				option === undefined ||
				option.disabled ||
				router.state.location !== source ||
				!navigation.canNavigateFn()
			)
				return;
			// Consume the committed visit before invoking a synchronous draft mutation.
			chooseRef.current = undefined;
			option.onSelectFn();
			setCreatingFn(false);
		};
		return () => {
			chooseRef.current = undefined;
		};
	}, [
		childOpen,
		creating,
		appendOptions,
		router,
		source,
		navigation,
	]);
	useLayoutEffect(() => {
		if (childOpen && creating)
			childRef.current?.focus({
				preventScroll: true,
			});
	}, [
		childOpen,
		creating,
	]);
	const completeExitFn = useCallback(() => {
		completeChildExitFn(panelId);
	}, [
		completeChildExitFn,
		panelId,
	]);
	const candidates = useMemo(
		() =>
			options.map(({ id, ...option }) => ({
				identity: id,
				...option,
			})),
		[
			options,
		],
	);
	const matchingIds = useFuseSearch(candidates, query);
	const byId = new Map(
		options.map((option) => [
			option.id,
			option,
		]),
	);
	const matchingOptions = matchingIds.flatMap((id) => {
		const option = byId.get(id);
		return option === undefined
			? []
			: [
					option,
				];
	});
	const chooseFn = useCallback((option: ActionMenuOption) => chooseRef.current?.(option.id), []);
	const onChoiceKeyDownFn = (event: KeyboardEvent<HTMLElement>) => {
		if (
			!creating ||
			event.defaultPrevented ||
			hasModifierKeyFn(event) ||
			!/^[1-9]$/.test(event.key)
		)
			return;
		event.preventDefault();
		event.stopPropagation();
		if (event.repeat || event.nativeEvent.isComposing) return;
		const option = appendOptions?.[Number(event.key) - 1];
		if (option !== undefined) chooseFn(option);
	};
	return {
		open,
		childOpen,
		childVisible: childOpen || exitingPanelId === panelId,
		completeExitFn,
		creating,
		target,
		childTarget,
		childRef,
		matchingOptions,
		query,
		setQueryFn,
		openFn: () => {
			if (canNavigateFn()) navigateFn(panelId, 1);
		},
		closeFn: () => {
			if (canNavigateFn()) navigateFn(panelId, 0);
		},
		createFn: () => {
			if (!canNavigateFn()) return;
			setCreatingFn(true);
			navigateFn(panelId, 2);
		},
		editFn: (index) => {
			if (!canNavigateFn()) return;
			onSelectFn(index);
			setCreatingFn(false);
			navigateFn(panelId, 2);
		},
		backFn: () => {
			if (canNavigateFn()) navigateFn(panelId, 1);
		},
		chooseFn,
		onChoiceKeyDownFn,
	};
};
