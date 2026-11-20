import type { SectionDescriptor } from "~studio/item-authoring/type/SectionDescriptor";

const FormSections = [
	{
		id: "identity",
		label: "Item",
		shortcut: "i",
	},
	{
		id: "artwork",
		label: "Artwork",
		shortcut: "a",
	},
	{
		id: "groups",
		label: "Group",
		shortcut: "q",
	},
	{
		id: "lighting",
		label: "Lighting",
		shortcut: "g",
	},
	{
		id: "apply",
		label: "Apply",
		shortcut: "m",
	},
	{
		id: "receive",
		label: "Receive",
		shortcut: "y",
	},
	{
		id: "production",
		label: "Production",
		shortcut: "p",
	},
	{
		id: "interval",
		label: "Intervals",
		shortcut: "t",
	},
] as const satisfies ReadonlyArray<SectionDescriptor>;

const DetailSections = [
	...FormSections,
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
	},
] as const satisfies ReadonlyArray<SectionDescriptor>;

/** Detail and authoring share capability order; detail adds the Delete section. */
export const readSectionsFn = (
	mode: "detail" | "form" = "detail",
): ReadonlyArray<SectionDescriptor> => (mode === "form" ? FormSections : DetailSections).slice();
