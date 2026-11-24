import type { StudioVisualSectionSchema } from "~studio/resource-authoring/schema/StudioVisualSectionSchema";

/** Artwork and Image detail sections in navigation order, with their section shortcuts. */
export const StudioVisualDetailSections = [
	{
		id: "overview",
		label: "Overview",
		shortcut: "o",
	},
	{
		id: "usage",
		label: "Usage",
		shortcut: "u",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
	},
] as const satisfies ReadonlyArray<{
	readonly id: StudioVisualSectionSchema.Type;
	readonly label: string;
	readonly shortcut: string;
}>;
