import { EditorWorkspaceRoutes } from "~/authoring-shell/constant/EditorWorkspaceRoutes";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import {
	type ParsedLocation,
	resolvePath,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";

export namespace useEditorActiveWorkspace {
	export interface Output {
		readonly activeWorkspace: EditorWorkspaceRoutes.Id | undefined;
		readonly transitioningWorkspace: EditorWorkspaceRoutes.Id | undefined;
	}
}

/** Projects accepted pending navigation over the currently committed editor workspace. */
export const useEditorActiveWorkspace = (projectId: string): useEditorActiveWorkspace.Output => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const readWorkspaceFn = (location: ParsedLocation) => {
		// Native parsed matches preserve the project's custom route-ID decoding.
		const matches = router.matchRoutes(location);
		return EditorWorkspaceRoutes.find(({ matchTo }) =>
			matches.some(
				(match) =>
					match.routeId === resolvePath(studioEntry, matchTo) &&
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
