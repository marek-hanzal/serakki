export const EditorArtworkDetailSections = [
	{
		id: "overview",
		label: "Overview",
		shortcut: "o",
		to: "./artwork/$resourceUid/detail/overview",
	},
	{
		id: "usage",
		label: "Usage",
		shortcut: "u",
		to: "./artwork/$resourceUid/detail/usage",
	},
	{
		id: "notes",
		label: "Notes",
		shortcut: "n",
		to: "./artwork/$resourceUid/detail/notes",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
		to: "./artwork/$resourceUid/detail/delete",
	},
] as const;

export namespace EditorArtworkDetailSections {
	export type Section = (typeof EditorArtworkDetailSections)[number];
}
