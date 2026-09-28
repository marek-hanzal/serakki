export const EditorImageDetailSections = [
	{
		id: "overview",
		label: "Overview",
		shortcut: "o",
		to: "/editor/$projectId/images/$resourceUid/detail/overview",
	},
	{
		id: "usage",
		label: "Usage",
		shortcut: "u",
		to: "/editor/$projectId/images/$resourceUid/detail/usage",
	},
	{
		id: "notes",
		label: "Notes",
		shortcut: "n",
		to: "/editor/$projectId/images/$resourceUid/detail/notes",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
		to: "/editor/$projectId/images/$resourceUid/detail/delete",
	},
] as const;

export type EditorImageDetailSection = (typeof EditorImageDetailSections)[number];
