import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { type ParsedLocation, useRouter, useRouterState } from "@tanstack/react-router";
import { use, useCallback, useMemo } from "react";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";

export namespace useStudioFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly identity: string;
	}
	export interface Output {
		readonly canActFn: () => boolean;
		readonly navigateFn: (target: ParsedLocation, replace?: boolean) => Promise<void>;
		readonly discardFn: (target: ParsedLocation) => Promise<void>;
	}
}

/** Keeps a form's leave decision and delayed history return inside its exact routed session. */
export const useStudioFormNavigation = ({
	projectId,
	identity,
}: useStudioFormNavigation.Props): useStudioFormNavigation.Output => {
	const router = useRouter();
	const registry = use(RegistryContext);
	const epochAtom = StudioProjectReplacementEpochAtom(projectId);
	const epoch = useAtomValue(epochAtom);
	const navigation = useStudioShellNavigation();
	const unsaved = useStudioUnsavedChangesOwner();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	// One routed form session owns its in-flight leave and the return waiting in native history.
	const owner = useMemo(
		() => ({
			pending: false,
		}),
		[
			source,
			projectId,
			identity,
			epoch,
			router,
		],
	);
	const ownsSourceFn = useCallback(
		() =>
			registry.get(epochAtom) === epoch &&
			router.state.location === source &&
			navigation.canNavigateFn(),
		[
			registry,
			epochAtom,
			epoch,
			router,
			source,
			navigation,
		],
	);
	const { isCurrentFn, returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn,
	});
	const canActFn = useCallback(
		() => navigation.enabled && isCurrentFn() && !owner.pending,
		[
			navigation.enabled,
			isCurrentFn,
			owner,
		],
	);
	const runFn = useCallback(
		async (target: ParsedLocation, replace: boolean, discard: boolean) => {
			if (!canActFn()) return;
			owner.pending = true;
			try {
				if (discard && !(await unsaved.requestLeaveFn())) return;
				// A discard opens its own Shell prompt; the form must still own its source after the decision.
				if (!isCurrentFn()) return;
				await returnFn(target, replace);
			} finally {
				owner.pending = false;
			}
		},
		[
			canActFn,
			isCurrentFn,
			owner,
			unsaved,
			returnFn,
		],
	);
	const navigateFn = useCallback(
		(target: ParsedLocation, replace = false) => runFn(target, replace, false),
		[
			runFn,
		],
	);
	const discardFn = useCallback(
		(target: ParsedLocation) => runFn(target, true, true),
		[
			runFn,
		],
	);
	return {
		canActFn,
		navigateFn,
		discardFn,
	};
};
