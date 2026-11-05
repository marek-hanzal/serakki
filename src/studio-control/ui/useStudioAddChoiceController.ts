import { type ParsedLocation, useRouter, useRouterState } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { readTopOverlayFx } from "~/ui/fx/readTopOverlayFx";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { useStudioAddChoiceGroup } from "~/studio-control/ui/useStudioAddChoiceGroup";
import type { StudioCollectionAddGroup } from "~/studio-control/type/StudioCollectionAddGroup";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

interface Opening {
	readonly source: ParsedLocation;
}

export namespace useStudioAddChoiceController {
	export interface Props {
		readonly options: readonly ActionMenuOption[];
		readonly groups?: readonly StudioCollectionAddGroup[];
	}

	export interface Output {
		readonly triggerRef: RefObject<HTMLButtonElement | null>;
		readonly disabled: boolean;
		readonly openFn: () => void;
		readonly dialog:
			| {
					readonly chooseFn: (option: ActionMenuOption) => void;
					readonly options: readonly ActionMenuOption[];
					readonly title?: string;
					readonly backFn?: () => void;
					readonly closeFn: () => void;
					readonly restoreFocusFn: () => void;
			  }
			| undefined;
	}
}

/** One opening admits one current domain callback from the exact routed form visit. */
export const useStudioAddChoiceController = ({
	options,
	groups,
}: useStudioAddChoiceController.Props): useStudioAddChoiceController.Output => {
	const choices = useStudioAddChoiceGroup({
		options,
		groups,
	});
	const router = useRouter();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const navigation = useStudioShellNavigation();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const claim = useExclusiveAction<Opening>();
	const opening = claim.active;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			router,
			source,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		const current = claim.readActiveFn();
		if (current !== null && current.source !== source) claim.releaseFn(current);
		return () => {
			owner.active = false;
		};
	}, [
		owner,
		source,
		claim.readActiveFn,
		claim.releaseFn,
	]);

	const committedChooseRef = useRef<((option: ActionMenuOption) => void) | undefined>(undefined);
	const chooseFn = useCallback(
		(option: ActionMenuOption) => {
			if (
				committedChooseRef.current !== chooseFn ||
				!owner.active ||
				opening === null ||
				opening.source !== source ||
				claim.readActiveFn() !== opening ||
				router.state.location !== source ||
				!navigation.canNavigateFn() ||
				option.disabled ||
				!choices.options.includes(option)
			)
				return;
			if (choices.choosingGroup) {
				committedChooseRef.current = undefined;
				option.onSelectFn();
				return;
			}
			// Release synchronously before the callback can publish or receive another queued key/click.
			claim.releaseFn(opening);
			option.onSelectFn();
		},
		[
			owner,
			opening,
			source,
			claim.readActiveFn,
			claim.releaseFn,
			router,
			navigation,
			choices.options,
			choices.choosingGroup,
		],
	);
	useLayoutEffect(() => {
		committedChooseRef.current = chooseFn;
		return () => {
			committedChooseRef.current = undefined;
		};
	}, [
		chooseFn,
	]);
	const closeFn = useCallback(() => {
		if (owner.active && opening !== null) claim.releaseFn(opening);
	}, [
		owner,
		opening,
		claim.releaseFn,
	]);
	const restoreFocusFn = useCallback(() => {
		if (owner.active && router.state.location === source && claim.readActiveFn() === null)
			triggerRef.current?.focus();
	}, [
		owner,
		router,
		source,
		claim.readActiveFn,
	]);
	const disabled = !navigation.enabled || options.every((option) => option.disabled);
	return {
		triggerRef,
		disabled,
		openFn: () => {
			if (
				disabled ||
				!owner.active ||
				router.state.location !== source ||
				!navigation.canNavigateFn() ||
				Effect.runSync(readTopOverlayFx(document)) !== undefined
			)
				return;
			choices.resetFn();
			claim.claimFn({
				source,
			});
		},
		dialog:
			opening === null || opening.source !== source
				? undefined
				: {
						chooseFn,
						options: choices.options,
						title: choices.title,
						backFn: choices.canGoBack
							? () => {
									committedChooseRef.current = undefined;
									choices.resetFn();
								}
							: undefined,
						closeFn,
						restoreFocusFn,
					},
	};
};
