import type { ProjectSectionDescriptor } from "~studio/project-authoring/type/ProjectSectionDescriptor";

export const ProjectSections = [
	{
		id: "general",
		label: "General",
		shortcut: "g",
	},
	{
		id: "board",
		label: "Board",
		shortcut: "b",
	},
	{
		id: "introduction",
		label: "Introduction",
		shortcut: "r",
	},
	{
		id: "translations",
		label: "Translations",
		shortcut: "t",
	},
] as const satisfies ReadonlyArray<ProjectSectionDescriptor>;
