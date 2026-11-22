import { type ParsedLocation, useRouter, useRouterState } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { readTopOverlayFx } from "~/primitive/fx/readTopOverlayFx";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

interface Opening {
	readonly source: ParsedLocation;
}

export namespace useStudioAddChoiceController {
	export interface Props {
		readonly options: readonly StudioAddChoiceOption[];
	}

	export interface Output {
		readonly triggerRef: RefObject<HTMLButtonElement | null>;
		readonly disabled: boolean;
		readonly openFn: () => void;
		readonly dialog:
			| {
					readonly chooseFn: (option: StudioAddChoiceOption) => void;
					readonly options: readonly StudioAddChoiceOption[];
					readonly closeFn: () => void;
					readonly restoreFocusFn: () => void;
			  }
			| undefined;
	}
}

/** One opening admits one current domain callback from the exact routed form visit. */
export const useStudioAddChoiceController = ({
	options,
}: useStudioAddChoiceController.Props): useStudioAddChoiceController.Output => {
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

	const committedChooseRef = useRef<((option: StudioAddChoiceOption) => void) | undefined>(
		undefined,
	);
	const chooseFn = useCallback(
		(option: StudioAddChoiceOption) => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Choosing requires the exact committed callback and option plus live owner, route and overlay admission.
				committedChooseRef.current !== chooseFn ||
				!owner.active ||
				opening === null ||
				opening.source !== source ||
				claim.readActiveFn() !== opening ||
				router.state.location !== source ||
				!navigation.canNavigateFn() ||
				option.disabled ||
				!options.includes(option)
			)
				return;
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
			options,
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
				// biome-ignore lint/plugin/review-long-condition: Opening requires the original route and a live owner with navigation permission and no competing overlay.
				disabled ||
				!owner.active ||
				router.state.location !== source ||
				!navigation.canNavigateFn() ||
				Effect.runSync(readTopOverlayFx(document)) !== undefined
			)
				return;
			claim.claimFn({
				source,
			});
		},
		dialog:
			opening === null || opening.source !== source
				? undefined
				: {
						chooseFn,
						options,
						closeFn,
						restoreFocusFn,
					},
	};
};
