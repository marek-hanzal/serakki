import type { SectionDescriptor } from "~/item-authoring/type/SectionDescriptor";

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
		id: "rulesets",
		label: "RuleSets",
		shortcut: "r",
	},
	{
		id: "conditions",
		label: "Conditions",
		shortcut: "c",
	},
	{
		id: "influences",
		label: "Influences",
		shortcut: "u",
	},
	{
		id: "counters",
		label: "Counters",
		shortcut: "v",
	},
	{
		id: "moves",
		label: "Move",
		shortcut: "w",
	},
	{
		id: "lines",
		label: "Lines",
		shortcut: "l",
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
		label: "Interval",
		shortcut: "t",
	},
	{
		id: "lifetime",
		label: "Lifetime",
		shortcut: "f",
	},
	{
		id: "reactions",
		label: "Reactions",
		shortcut: "b",
	},
] as const satisfies ReadonlyArray<SectionDescriptor>;

const DetailSections = [
	...FormSections,
	{
		id: "diagnostics",
		label: "Diagnostics",
		shortcut: "x",
	},
	{
		id: "chain",
		label: "Chain",
		shortcut: "h",
	},
	{
		id: "paths",
		label: "Paths",
		shortcut: "s",
	},
	{
		id: "connections",
		label: "Connections",
		shortcut: "o",
	},
	{
		id: "notes",
		label: "Notes",
		shortcut: "n",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
	},
] as const satisfies ReadonlyArray<SectionDescriptor>;

/** Detail and authoring share capability order; analysis and project tools extend detail. */
export const readSectionsFn = (
	mode: "detail" | "form" = "detail",
): ReadonlyArray<SectionDescriptor> => (mode === "form" ? FormSections : DetailSections);
