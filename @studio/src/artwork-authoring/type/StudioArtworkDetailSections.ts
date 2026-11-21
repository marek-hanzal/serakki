export const StudioArtworkDetailSections = [
	{
		id: "overview",
		label: "Overview",
		shortcut: "o",
		to: "/studio/$projectId/artwork/$resourceUid/detail/overview",
	},
	{
		id: "usage",
		label: "Usage",
		shortcut: "u",
		to: "/studio/$projectId/artwork/$resourceUid/detail/usage",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
		to: "/studio/$projectId/artwork/$resourceUid/detail/delete",
	},
] as const;

export namespace StudioArtworkDetailSections {
	export type Section = (typeof StudioArtworkDetailSections)[number];
}
