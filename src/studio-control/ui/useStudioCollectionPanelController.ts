import { match } from "ts-pattern";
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
import { StudioFormPanelScopeContext } from "~/studio-control/ui/StudioFormPanelScopeContext";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
import { useStudioAddChoiceGroup } from "~/studio-control/ui/useStudioAddChoiceGroup";
import type { StudioCollectionAddGroup } from "~/studio-control/type/StudioCollectionAddGroup";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";
import { useFuseSearch } from "~/ui/ui/useFuseSearch";

export namespace useStudioCollectionPanelController {
	export interface Props {
		readonly activeIndex: number | undefined;
		readonly selectionKey: number;
		readonly listTitle: string;
		readonly entryTitle: string;
		readonly onDuplicateFn?: (index: number) => void;
		readonly onRemoveFn?: (index: number) => void;
		readonly onMoveFn?: (from: number, to: number) => void;
		readonly root?: boolean;
		readonly inline?: boolean;
		readonly initialOpen?: boolean;
		readonly onAddFn?: () => void;
		readonly options: readonly StudioSearchOption[];
		readonly appendOptions: readonly ActionMenuOption[] | undefined;
		readonly appendGroups?: readonly StudioCollectionAddGroup[];
		readonly focusRequest?: useStudioCollectionSelectorController.FocusRequest;
		readonly onSelectFn: (index: number) => void;
	}
	export interface Output {
		readonly open: boolean;
		readonly listVisible: boolean;
		readonly completeListExitFn: () => void;
		readonly listScope: StudioFormPanelsContext.Slot | undefined;
		readonly childScope: StudioFormPanelsContext.Slot | undefined;
		readonly childOpen: boolean;
		readonly childVisible: boolean;
		readonly completeExitFn: () => void;
		readonly creating: boolean;
		readonly choiceOptions: readonly ActionMenuOption[];
		readonly choiceTitle?: string;
		readonly backChoiceFn?: () => void;
		readonly target: HTMLDivElement | null;
		readonly childTarget: HTMLDivElement | null;
		readonly childRef: RefObject<HTMLElement | null>;
		readonly matchingOptions: readonly StudioSearchOption[];
		readonly query: string;
		readonly setQueryFn: (query: string) => void;
		readonly openFn: () => void;
		readonly createFn: () => void;
		readonly editFn: (index: number) => void;
		readonly duplicateFn: (index: number) => void;
		readonly removeFn: (index: number) => void;
		readonly moveFn: (index: number, direction: -1 | 1) => void;
		readonly chooseFn: (option: ActionMenuOption) => void;
		readonly onChoiceKeyDownFn: (event: KeyboardEvent<HTMLElement>) => void;
	}
}

/** Owns one collection's Create/Edit visit and admits a choice once from its current draft. */
export const useStudioCollectionPanelController = ({
	activeIndex,
	selectionKey,
	listTitle,
	entryTitle,
	onDuplicateFn,
	onRemoveFn,
	onMoveFn,
	root = false,
	inline = false,
	initialOpen = false,
	onAddFn,
	options,
	appendOptions,
	appendGroups,
	focusRequest,
	onSelectFn,
}: useStudioCollectionPanelController.Props): useStudioCollectionPanelController.Output => {
	const router = useRouter();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const navigation = useStudioShellNavigation();
	const panels = useContext(StudioFormPanelsContext);
	const scope = useContext(StudioFormPanelScopeContext);
	if (panels === undefined) throw new Error("Collection panels require a form panel workspace.");
	const {
		active,
		exiting,
		targets,
		isCurrentFn,
		rebaseFn,
		navigateFn,
		retireFn,
		completeExitFn: completePanelExitFn,
		returnToFn,
	} = panels;
	const panelId = useId();
	const listDepth = match({
		inline,
		root,
	})
		.with(
			{
				inline: true,
			},
			() => scope?.depth ?? 0,
		)
		.with(
			{
				root: true,
			},
			() => 0,
		)
		.otherwise(() => (scope?.depth ?? 0) + 1);
	const childDepth = listDepth + 1;
	const navigateToFn = useCallback(
		(destination: StudioFormPanelsContext.Destination): boolean => {
			if (inline) {
				if (destination === "list") {
					if (scope === undefined || !isCurrentFn(scope)) return false;
					returnToFn(scope, scope);
					return true;
				}
				return navigateFn(panelId, childDepth, scope, "detail", {
					list: listTitle,
					entry: entryTitle,
				});
			}
			return navigateFn(panelId, listDepth, scope, destination, {
				list: listTitle,
				entry: entryTitle,
			});
		},
		[
			inline,
			scope,
			isCurrentFn,
			returnToFn,
			navigateFn,
			panelId,
			childDepth,
			listDepth,
			listTitle,
			entryTitle,
		],
	);

	const canNavigateFn = () =>
		router.state.location === source && navigation.canNavigateFn() && isCurrentFn(scope);
	const [creating, setCreatingFn] = useState(false);
	const choices = useStudioAddChoiceGroup({
		options: appendOptions ?? [],
		groups: appendGroups,
	});
	const [query, setQueryFn] = useState("");
	const childRef = useRef<HTMLElement | null>(null);
	const chooseRef = useRef<((id: string) => void) | undefined>(undefined);
	const lastFocusAttempt = useRef<number | undefined>(undefined);
	const open =
		inline ||
		root ||
		active.some((slot) => slot.panelId === panelId && slot.depth === listDepth);
	const child = active.find((slot) => slot.panelId === panelId && slot.depth === childDepth);
	const renderedVisit = useRef({
		selectionKey,
		child,
	});
	const retargeting =
		child !== undefined &&
		!creating &&
		renderedVisit.current.selectionKey !== selectionKey &&
		renderedVisit.current.child === child;
	const childOpen = child !== undefined && !retargeting;
	useLayoutEffect(() => {
		renderedVisit.current = {
			selectionKey,
			child,
		};
		if (retargeting) navigateToFn("entry");
	}, [
		selectionKey,
		child,
		retargeting,
		navigateToFn,
	]);
	const target = targets.get(listDepth) ?? null;
	const childTarget = targets.get(childDepth) ?? null;
	const initialized = useRef(false);
	useLayoutEffect(() => {
		if (initialized.current || !initialOpen) return;
		if (navigateToFn("entry")) initialized.current = true;
	}, [
		initialOpen,
		navigateToFn,
	]);
	useLayoutEffect(
		() => () => retireFn(panelId),
		[
			retireFn,
			panelId,
		],
	);
	useLayoutEffect(() => {
		if (focusRequest === undefined || lastFocusAttempt.current === focusRequest.attempt) return;
		if (!childOpen && !navigateToFn("entry")) return;
		lastFocusAttempt.current = focusRequest.attempt;
		setCreatingFn(false);
	}, [
		focusRequest?.attempt,
		childOpen,
		navigateToFn,
	]);
	useLayoutEffect(() => {
		if (childOpen && !creating && activeIndex === undefined) navigateToFn("list");
	}, [
		childOpen,
		creating,
		activeIndex,
		navigateToFn,
	]);
	useLayoutEffect(() => {
		if (!childOpen || !creating) return;
		chooseRef.current = (id) => {
			const option = choices.options.find((option) => option.id === id);
			if (option === undefined || option.disabled) return;
			if (
				router.state.location !== source ||
				!navigation.canNavigateFn() ||
				!isCurrentFn(child)
			)
				return;
			// Consume the committed visit before invoking a synchronous draft mutation.
			chooseRef.current = undefined;
			option.onSelectFn();
			if (!choices.choosingGroup) setCreatingFn(false);
		};
		return () => {
			chooseRef.current = undefined;
		};
	}, [
		childOpen,
		creating,
		choices.options,
		choices.choosingGroup,
		router,
		source,
		navigation,
		child,
		isCurrentFn,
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
	const completeExitFn = useCallback(
		() => completePanelExitFn(panelId, childDepth),
		[
			completePanelExitFn,
			panelId,
			childDepth,
		],
	);
	const completeListExitFn = useCallback(
		() => completePanelExitFn(panelId, listDepth),
		[
			completePanelExitFn,
			panelId,
			listDepth,
		],
	);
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
		const option = choices.options[Number(event.key) - 1];
		if (option !== undefined) chooseFn(option);
	};
	return {
		open,
		childOpen,
		listVisible:
			open || exiting.some((slot) => slot.panelId === panelId && slot.depth === listDepth),
		completeListExitFn,
		listScope: inline
			? scope
			: active.find((slot) => slot.panelId === panelId && slot.depth === listDepth),
		childScope: child,
		childVisible:
			childOpen ||
			exiting.some((slot) => slot.panelId === panelId && slot.depth === childDepth),
		completeExitFn,
		creating,
		choiceOptions: choices.options,
		choiceTitle: choices.title,
		backChoiceFn: choices.canGoBack
			? () => {
					chooseRef.current = undefined;
					choices.resetFn();
					childRef.current?.focus({
						preventScroll: true,
					});
				}
			: undefined,
		target,
		childTarget,
		childRef,
		matchingOptions,
		query,
		setQueryFn,
		openFn: () => {
			if (canNavigateFn()) navigateToFn("list");
		},
		createFn: () => {
			if (!canNavigateFn()) return;
			chooseRef.current = undefined;
			choices.resetFn();
			if (!navigateToFn("entry")) return;
			if (onAddFn !== undefined) {
				onAddFn();
				setCreatingFn(false);
			} else setCreatingFn(true);
		},
		editFn: (index) => {
			if (!canNavigateFn()) return;
			if (!navigateToFn("entry")) return;
			onSelectFn(index);
			setCreatingFn(false);
		},
		duplicateFn: (index) => {
			if (!canNavigateFn() || onDuplicateFn === undefined) return;
			if (!navigateToFn("entry")) return;
			setCreatingFn(false);
			onDuplicateFn(index);
		},
		removeFn: (index) => {
			if (!canNavigateFn() || onRemoveFn === undefined) return;
			if (
				index === activeIndex &&
				child !== undefined &&
				!navigateToFn(options.length === 1 ? "list" : "entry")
			)
				return;
			if (index === activeIndex) setCreatingFn(false);
			else if (child !== undefined && !rebaseFn(child)) return;
			onRemoveFn(index);
		},
		moveFn: (index, direction) => {
			if (!canNavigateFn() || onMoveFn === undefined) return;
			if (child !== undefined && !rebaseFn(child)) return;
			onMoveFn(index, index + direction);
		},
		chooseFn,
		onChoiceKeyDownFn,
	};
};
