import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { useStudioAvailableWorkspaces } from "~studio/authoring-shell/ui/useStudioAvailableWorkspaces";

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
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const workspaces = useStudioAvailableWorkspaces();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			router,
			studioEntry,
			enabled,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	useHotkeys(
		workspaces.map(({ shortcut, to }) => ({
			hotkey: shortcut,
			callback: (event) => {
				if (event.repeat || !owner.active || !enabled || !canNavigateFn()) return;
				// Read the Router's target before React retires this visit; same-project navigation may supersede a waiting workspace.
				if (
					!router
						.matchRoutes(router.state.location)
						.some(
							(match) =>
								match.fullPath === studioEntry &&
								"projectId" in match.params &&
								match.params.projectId === projectId,
						)
				)
					return;
				void router.navigate({
					from: studioEntry,
					to,
					params: {
						projectId,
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
