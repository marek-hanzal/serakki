import { StudioWorkspaceRoutes } from "~studio/authoring-shell/constant/StudioWorkspaceRoutes";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import {
	type ParsedLocation,
	resolvePath,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";

export namespace useStudioActiveWorkspace {
	export interface Output {
		readonly activeWorkspace: StudioWorkspaceRoutes.Id | undefined;
		readonly transitioningWorkspace: StudioWorkspaceRoutes.Id | undefined;
	}
}

/** Projects accepted pending navigation over the currently committed Studio workspace. */
export const useStudioActiveWorkspace = (projectId: string): useStudioActiveWorkspace.Output => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const readWorkspaceFn = (location: ParsedLocation) => {
		// Native parsed matches preserve the project's custom route-ID decoding.
		const matches = router.matchRoutes(location);
		return StudioWorkspaceRoutes.find(({ matchTo }) =>
			matches.some(
				(match) =>
					match.fullPath === resolvePath(studioEntry, matchTo, "preserve") &&
					"projectId" in match.params &&
					match.params.projectId === projectId,
			),
		)?.id;
	};

	return useRouterState({
		select: (state) => {
			// Presented matches can still belong to the old workspace while a loader waits.
			const transitioningWorkspace =
				state.status === "pending" ? readWorkspaceFn(state.location) : undefined;
			return {
				activeWorkspace:
					transitioningWorkspace ??
					readWorkspaceFn(state.resolvedLocation ?? state.location),
				transitioningWorkspace,
			};
		},
	});
};
