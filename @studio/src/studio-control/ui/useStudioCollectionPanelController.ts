// long-file: 367 lines; one collection visit: list and entry slots, create-choice admission and the row commands share the panel slot, its navigation guard and the selection they follow; selection state and search are their own hooks.
import { match } from "ts-pattern";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useCallback, useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { StudioFormPanelScopeContext } from "~studio/studio-control/ui/StudioFormPanelScopeContext";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";
import { useStudioCollectionSelection } from "~studio/studio-control/ui/useStudioCollectionSelection";

export namespace useStudioCollectionPanelController {
	/** Caller-owned selection: the caller selects entries, including the rows it inserts. */
	export interface Selection {
		readonly activeIndex: number | undefined;
		/** Changes whenever the caller starts a new entry visit. */
		readonly selectionKey: number | string;
	}

	export interface Props extends useStudioCollectionSelection.Props {
		readonly listTitle: string;
		readonly entryTitle: string;
		readonly root?: boolean;
		readonly inline?: boolean;
		readonly initialOpen?: boolean;
		readonly initialOpenToList?: boolean;
		/** Authored identity for rows and entry visits; without it rows keep owner-local keys. */
		readonly itemKeyFn?: (index: number) => string | number;
		readonly selection?: Selection;
		/** Runs when the author opens an entry from the list, after its selection. */
		readonly onEntrySelectFn?: (index: number) => void;
		readonly onAddFn?: () => void | boolean | Promise<boolean>;
		readonly addOptions?: readonly StudioAddChoiceOption[];
		readonly onDuplicateFn?: (index: number) => void | boolean | Promise<boolean>;
		readonly onRemoveFn?: (index: number) => void;
		readonly onMoveFn?: (from: number, to: number) => void;
		readonly removeDisabledFn?: (index: number) => boolean;
	}

	export interface Output {
		readonly activeIndex: number | undefined;
		readonly selectionKey: number | string;
		readonly rowKeys: readonly (number | string)[];
		readonly open: boolean;
		readonly listScope: StudioFormPanelsContext.Slot | undefined;
		readonly childScope: StudioFormPanelsContext.Slot | undefined;
		readonly childOpen: boolean;
		readonly creating: boolean;
		readonly canCreate: boolean;
		readonly target: HTMLDivElement | null;
		readonly childTarget: HTMLDivElement | null;
		readonly canNavigateFn: () => boolean;
		readonly openFn: () => boolean;
		readonly createFn: () => void;
		readonly editFn: (index: number) => void;
		readonly duplicateFn: (index: number) => void;
		readonly removeFn: (index: number) => void;
		readonly moveFn: (index: number, direction: -1 | 1) => void;
		readonly chooseFn: (option: StudioAddChoiceOption) => void;
	}
}

/** Runs `acceptFn` once the caller admits its edit; `false` leaves the collection unchanged. */
const admitFn = (
	result: void | boolean | Promise<boolean>,
	acceptFn: () => void,
): boolean | Promise<boolean> => {
	const completeFn = (accepted: boolean | void) => {
		if (accepted === false) return false;
		acceptFn();
		return true;
	};
	return result instanceof Promise ? result.then(completeFn) : completeFn(result);
};

/** Owns one collection's selection and Create/Edit visit; row commands admit their edit before the visit follows. */
export const useStudioCollectionPanelController = ({
	listTitle,
	entryTitle,
	root = false,
	inline = false,
	initialOpen = false,
	initialOpenToList = false,
	count,
	itemKeyFn,
	initialSelectedIndex,
	selectedIndex,
	onSelectedIndexChangeFn,
	selection: callerSelection,
	onEntrySelectFn,
	onAddFn,
	addOptions,
	onDuplicateFn,
	onRemoveFn,
	onMoveFn,
	removeDisabledFn,
	focusRequest,
}: useStudioCollectionPanelController.Props): useStudioCollectionPanelController.Output => {
	const router = useRouter();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const navigation = useStudioShellNavigation();
	const panels = useContext(StudioFormPanelsContext);
	const scope = useContext(StudioFormPanelScopeContext);
	if (panels === undefined) throw new Error("Collection panels require a form panel workspace.");
	const { active, targets, isCurrentFn, rebaseFn, navigateFn, retireFn, returnToFn } = panels;
	const ownSelection = useStudioCollectionSelection({
		count,
		initialSelectedIndex,
		selectedIndex,
		onSelectedIndexChangeFn,
		focusRequest: callerSelection === undefined ? focusRequest : undefined,
	});
	const activeIndex =
		callerSelection === undefined ? ownSelection.activeIndex : callerSelection.activeIndex;
	const selectionKey =
		callerSelection?.selectionKey ??
		(activeIndex === undefined || itemKeyFn === undefined
			? ownSelection.selectionKey
			: itemKeyFn(activeIndex));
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
	const chooseRef = useRef<((id: string) => void | Promise<void>) | undefined>(undefined);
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
		if (navigateToFn(initialOpenToList ? "list" : "entry")) initialized.current = true;
	}, [
		initialOpen,
		initialOpenToList,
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
	// Only an owned selection follows an insert; a caller-owned selection selects its own rows.
	const insertedFn = (index: number, duplicate: boolean) => {
		if (callerSelection === undefined) ownSelection.insertedFn(index, duplicate);
	};
	useLayoutEffect(() => {
		if (!childOpen || !creating) return;
		const acceptChoiceFn = (id: string): void | Promise<void> => {
			const option = addOptions?.find((option) => option.id === id);
			if (option === undefined || option.disabled) return;
			if (
				router.state.location !== source ||
				!navigation.canNavigateFn() ||
				!isCurrentFn(child)
			)
				return;
			// One visit admits one reservation; failure leaves its choice available for retry.
			chooseRef.current = undefined;
			const completeFn = (accepted: boolean) => {
				if (
					router.state.location !== source ||
					!navigation.canNavigateFn() ||
					!isCurrentFn(child)
				)
					return;
				if (!accepted) {
					chooseRef.current = acceptChoiceFn;
					return;
				}
				setCreatingFn(false);
			};
			const result = admitFn(option.onSelectFn(), () => insertedFn(count, false));
			return result instanceof Promise ? result.then(completeFn) : completeFn(result);
		};
		chooseRef.current = acceptChoiceFn;
		return () => {
			chooseRef.current = undefined;
		};
	}, [
		childOpen,
		creating,
		addOptions,
		router,
		source,
		navigation,
		child,
		isCurrentFn,
		insertedFn,
		count,
	]);
	const chooseFn = useCallback(
		(option: StudioAddChoiceOption) => chooseRef.current?.(option.id),
		[],
	);
	// After an admitted insert the visit follows the new row unless navigation moved on.
	const showInsertedFn = () => {
		if (canNavigateFn() && navigateToFn("entry")) setCreatingFn(false);
	};
	return {
		activeIndex,
		selectionKey,
		rowKeys:
			itemKeyFn === undefined
				? ownSelection.rowKeys
				: Array.from(
						{
							length: count,
						},
						(_, index) => itemKeyFn(index),
					),
		open,
		childOpen,
		listScope: inline
			? scope
			: active.find((slot) => slot.panelId === panelId && slot.depth === listDepth),
		childScope: child,
		creating,
		canCreate:
			onAddFn !== undefined || (addOptions?.some((option) => !option.disabled) ?? false),
		target,
		childTarget,
		canNavigateFn,
		openFn: () => canNavigateFn() && navigateToFn("list"),
		createFn: () => {
			if (!canNavigateFn()) return;
			chooseRef.current = undefined;
			if (onAddFn !== undefined)
				admitFn(onAddFn(), () => {
					insertedFn(count, false);
					showInsertedFn();
				});
			else if (navigateToFn("entry")) setCreatingFn(true);
		},
		editFn: (index) => {
			if (!canNavigateFn()) return;
			if (!navigateToFn("entry")) return;
			if (callerSelection === undefined) ownSelection.selectFn(index);
			onEntrySelectFn?.(index);
			setCreatingFn(false);
		},
		duplicateFn: (index) => {
			if (!canNavigateFn() || onDuplicateFn === undefined) return;
			admitFn(onDuplicateFn(index), () => {
				insertedFn(index + 1, true);
				showInsertedFn();
			});
		},
		removeFn: (index) => {
			if (!canNavigateFn() || onRemoveFn === undefined || removeDisabledFn?.(index) === true)
				return;
			if (
				index === activeIndex &&
				child !== undefined &&
				!navigateToFn(count === 1 ? "list" : "entry")
			)
				return;
			if (index === activeIndex) setCreatingFn(false);
			else if (child !== undefined && !rebaseFn(child)) return;
			ownSelection.removeFn(index, () => onRemoveFn(index));
		},
		moveFn: (index, direction) => {
			const to = index + direction;
			if (!canNavigateFn() || onMoveFn === undefined || to < 0 || to >= count) return;
			if (child !== undefined && !rebaseFn(child)) return;
			ownSelection.moveFn(index, to, () => onMoveFn(index, to));
		},
		chooseFn,
	};
};
