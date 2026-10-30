import { Boxes, FolderCog, Music2, Palette, GitBranch, type LucideIcon } from "lucide-react";
import type { StudioWorkspaceRoutes } from "~/authoring-shell/constant/StudioWorkspaceRoutes";

export const StudioWorkspaceGroups = [
	{
		id: "game",
		icon: Boxes,
		label: "Game",
		links: [
			{
				id: "items",
				description: "Objects, Lines & interactions",
			},
			{
				id: "spaces",
				description: "Rooms & starting layouts",
			},
			{
				id: "atmospheres",
				description: "Lighting & environments",
			},
		],
	},
	{
		id: "logic",
		icon: GitBranch,
		label: "Logic",
		links: [
			{
				id: "rulesets",
				description: "Named groups of rules",
			},
			{
				id: "conditions",
				description: "Alternative requirements",
			},
			{
				id: "influences",
				description: "Conditional production adjustments",
			},
		],
	},
	{
		id: "visuals",
		icon: Palette,
		label: "Visuals",
		links: [
			{
				id: "materials",
				description: "Surfaces & light response",
			},
			{
				id: "artwork",
				description: "Item & Board artwork",
			},
			{
				id: "images",
				description: "Covers, icons & illustrations",
			},
			{
				id: "cursors",
				description: "Pointers & interaction feedback",
			},
		],
	},
	{
		id: "audio",
		icon: Music2,
		label: "Audio",
		links: [
			{
				id: "music",
				description: "Your music library",
			},
			{
				id: "playlists",
				description: "Music for every Space",
			},
			{
				id: "sfx",
				description: "Sounds that bring it to life",
			},
		],
	},
	{
		id: "project",
		icon: FolderCog,
		label: "Project",
		links: [
			{
				id: "project",
				description: "Identity, rules & defaults",
			},
			{
				id: "notes",
				description: "Ideas & reminders",
			},
			{
				id: "mcp",
				description: "Connect your authoring tools",
			},
			{
				id: "build",
				description: "Validate & build a Serapack",
			},
			{
				id: "export",
				description: "Take your project with you",
			},
		],
	},
] as const satisfies ReadonlyArray<{
	readonly id: string;
	readonly icon: LucideIcon;
	readonly label: string;
	readonly links: ReadonlyArray<{
		readonly id: StudioWorkspaceRoutes.Id;
		readonly description: string;
	}>;
}>;

export namespace StudioWorkspaceGroups {
	export type Id = (typeof StudioWorkspaceGroups)[number]["id"];
	export type Group = (typeof StudioWorkspaceGroups)[number];
}
