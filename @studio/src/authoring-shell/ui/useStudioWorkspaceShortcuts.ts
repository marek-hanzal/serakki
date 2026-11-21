import { useHotkeys } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";
import { useStudioAvailableWorkspaces } from "~studio/authoring-shell/ui/useStudioAvailableWorkspaces";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";

export namespace useStudioWorkspaceShortcuts {
	export interface Props {
		readonly canNavigateFn: () => boolean;
		readonly enabled: boolean;
		readonly projectId: string;
	}
}

/** Owns the stable workspace shortcut map and its navigation policy. */
export const useStudioWorkspaceShortcuts = ({
	canNavigateFn,
	enabled,
	projectId,
}: useStudioWorkspaceShortcuts.Props) => {
	const router = useRouter();
	const workspaces = useStudioAvailableWorkspaces();
	// The visit is the project route: same-project navigation may supersede a waiting workspace.
	const ownsVisitFn = useRouteVisit({
		enabled,
		canNavigateFn,
		route: {
			path: "/studio/$projectId",
			params: {
				projectId,
			},
		},
	});
	useHotkeys(
		workspaces.map(({ shortcut, to, params }) => ({
			hotkey: shortcut,
			callback: (event) => {
				if (event.repeat || !ownsVisitFn()) return;
				void router.navigate({
					to,
					params: {
						projectId,
						...params,
					},
				});
			},
		})),
		{
			enabled,
			ignoreInputs: true,
			preventDefault: true,
			stopPropagation: true,
		},
	);
};
