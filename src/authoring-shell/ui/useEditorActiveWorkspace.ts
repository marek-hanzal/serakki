import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import {
	type ParsedLocation,
	resolvePath,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import {
	Boxes,
	PanelsTopLeft,
	AudioLines,
	FolderCog,
	Image,
	Images,
	LayoutGrid,
	Music2,
	NotebookPen,
	PackageCheck,
	RadioTower,
} from "lucide-react";

export const EditorWorkspaceRoutes = [
	{
		id: "project",
		icon: FolderCog,
		label: "Project",
		matchTo: "./project",
		shortcut: "Mod+Shift+P",
		to: "./project",
	},
	{
		id: "items",
		icon: Boxes,
		label: "Items",
		matchTo: "./editor",
		shortcut: "Mod+Shift+I",
		to: "./editor/items/list",
	},
	{
		id: "artwork",
		icon: Images,
		label: "Artwork",
		matchTo: "./artwork",
		shortcut: "Mod+Shift+A",
		to: "./artwork",
	},
	{
		id: "images",
		icon: Image,
		label: "Images",
		matchTo: "./images",
		shortcut: "Mod+Shift+G",
		to: "./images",
	},
	{
		id: "templates",
		icon: PanelsTopLeft,
		label: "Templates",
		matchTo: "./templates",
		shortcut: "Mod+Shift+T",
		to: "./templates",
	},
	{
		id: "music",
		icon: Music2,
		label: "Music",
		matchTo: "./music",
		shortcut: "Mod+Shift+S",
		to: "./music",
	},
	{
		id: "sfx",
		icon: AudioLines,
		label: "SFX",
		matchTo: "./sfx",
		shortcut: "Mod+Shift+F",
		to: "./sfx",
	},
	{
		id: "board",
		icon: LayoutGrid,
		label: "Board",
		matchTo: "./board",
		shortcut: "Mod+Shift+B",
		to: "./board",
	},

	{
		id: "mcp",
		icon: RadioTower,
		label: "MCP",
		matchTo: "./mcp",
		shortcut: "Mod+Shift+M",
		to: "./mcp",
	},
	{
		id: "notes",
		icon: NotebookPen,
		label: "Notes",
		matchTo: "./notes",
		shortcut: "Mod+Shift+N",
		to: "./notes",
	},
	{
		id: "build",
		icon: PackageCheck,
		label: "Build",
		matchTo: "./build",
		shortcut: "Mod+Shift+U",
		to: "./build",
	},
] as const;

export type EditorWorkspaceId = (typeof EditorWorkspaceRoutes)[number]["id"];

export namespace useEditorActiveWorkspace {
	export interface Output {
		readonly activeWorkspace: EditorWorkspaceId | undefined;
		readonly transitioningWorkspace: EditorWorkspaceId | undefined;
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
