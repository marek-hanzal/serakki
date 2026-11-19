import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";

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
] as const satisfies readonly {
	readonly value: SpaceSection;
	readonly label: string;
	readonly shortcut: string;
}[];
