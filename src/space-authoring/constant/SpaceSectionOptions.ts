import type { SpaceSection } from "~/space-authoring/type/SpaceSection";

/** Space detail and retained drafts share one section vocabulary and shortcut policy. */
export const SpaceSectionOptions = [
	{
		value: "general",
		label: "General",
		shortcut: "g",
	},
	{
		value: "board",
		label: "Board",
		shortcut: "b",
	},
	{
		value: "atmosphere",
		label: "Atmosphere",
		shortcut: "a",
	},
	{
		value: "lines",
		label: "Lines",
		shortcut: "l",
	},
	{
		value: "rulesets",
		label: "RuleSets",
		shortcut: "r",
	},
	{
		value: "conditions",
		label: "Conditions",
		shortcut: "c",
	},
	{
		value: "reactions",
		label: "Reactions",
		shortcut: "e",
	},
	{
		value: "interval",
		label: "Interval",
		shortcut: "i",
	},
	{
		value: "lifetime",
		label: "Lifetime",
		shortcut: "t",
	},
] as const satisfies readonly {
	readonly value: SpaceSection;
	readonly label: string;
	readonly shortcut: string;
}[];
