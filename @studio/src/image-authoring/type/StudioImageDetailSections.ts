export const StudioImageDetailSections = [
	{
		id: "overview",
		label: "Overview",
		shortcut: "o",
		to: "/studio/$projectId/images/$resourceUid/detail/overview",
	},
	{
		id: "usage",
		label: "Usage",
		shortcut: "u",
		to: "/studio/$projectId/images/$resourceUid/detail/usage",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
		to: "/studio/$projectId/images/$resourceUid/detail/delete",
	},
] as const;

export namespace StudioImageDetailSections {
	export type Section = (typeof StudioImageDetailSections)[number];
}
