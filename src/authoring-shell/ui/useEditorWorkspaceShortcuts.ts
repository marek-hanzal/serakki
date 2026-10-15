import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";

import { useEditorAvailableWorkspaces } from "~/authoring-shell/ui/useEditorAvailableWorkspaces";

export namespace useEditorWorkspaceShortcuts {
	export interface Props {
		readonly enabled: boolean;
		readonly projectId: string;
	}
}

/** Owns the stable workspace shortcut map and its navigation policy. */
export const useEditorWorkspaceShortcuts = ({
	enabled,
	projectId,
}: useEditorWorkspaceShortcuts.Props) => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const workspaces = useEditorAvailableWorkspaces();
	useHotkeys(
		workspaces.map(({ shortcut, to }) => ({
			hotkey: shortcut,
			callback: (event) => {
				if (event.repeat) return;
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
