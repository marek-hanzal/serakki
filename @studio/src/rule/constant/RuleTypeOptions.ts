import {
	Clock,
	CloudSun,
	Gauge,
	Grid3X3,
	Hash,
	Map as MapIcon,
	MoveHorizontal,
	SearchCheck,
} from "lucide-react";

/** Rule kinds an author may create; `exists`, `count` and `range` are presentation modes of one range Rule. */
export const RuleTypeOptions = [
	{
		value: "in-space",
		label: "In Space",
		description: "Require the action's physical room to use a selected Space definition.",
		icon: MapIcon,
	},
	{
		value: "has-counter",
		label: "Has Counter — Self",
		description: "Check whether Self currently has a catalogue Counter.",
		icon: Gauge,
	},
	{
		value: "counter",
		label: "Counter Value — Self",
		description: "Check a Counter on the exact Item running the action.",
		icon: Gauge,
	},
	{
		value: "exists",
		label: "Item exists",
		description: "Check whether the selected Item is in the search area.",
		icon: SearchCheck,
	},
	{
		value: "count",
		label: "Exact item count",
		description: "Require an exact number of selected Items.",
		icon: Hash,
	},
	{
		value: "range",
		label: "Item count range",
		description: "Require a minimum or maximum number of selected Items.",
		icon: MoveHorizontal,
	},
	{
		value: "pattern",
		label: "Pattern",
		description: "Match a fixed arrangement of Items and empty cells around the origin.",
		icon: Grid3X3,
	},
	{
		value: "atmosphere-phase",
		label: "Atmosphere",
		description: "Require an Atmosphere, optionally at a named daily phase, in a Space.",
		icon: CloudSun,
	},
	{
		value: "time",
		label: "Time of day range",
		description: "Require a time window, including windows that cross midnight.",
		icon: Clock,
	},
] as const;
