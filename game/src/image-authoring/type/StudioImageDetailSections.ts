export const StudioImageDetailSections = [
	{
		id: "overview",
		label: "Overview",
		shortcut: "o",
		to: "./images/$resourceUid/detail/overview",
	},
	{
		id: "usage",
		label: "Usage",
		shortcut: "u",
		to: "./images/$resourceUid/detail/usage",
	},
	{
		id: "notes",
		label: "Notes",
		shortcut: "n",
		to: "./images/$resourceUid/detail/notes",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
		to: "./images/$resourceUid/detail/delete",
	},
] as const;

export namespace StudioImageDetailSections {
	export type Section = (typeof StudioImageDetailSections)[number];
}
