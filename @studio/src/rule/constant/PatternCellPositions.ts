/** Board-relative directions are fixed; the center is the supplied origin, never a requirement. */
export const PatternCellPositions = [
	{
		dx: -1,
		dy: -1,
		label: "Above left",
	},
	{
		dx: 0,
		dy: -1,
		label: "Above",
	},
	{
		dx: 1,
		dy: -1,
		label: "Above right",
	},
	{
		dx: -1,
		dy: 0,
		label: "Left",
	},
	{
		dx: 0,
		dy: 0,
		label: "Origin",
	},
	{
		dx: 1,
		dy: 0,
		label: "Right",
	},
	{
		dx: -1,
		dy: 1,
		label: "Below left",
	},
	{
		dx: 0,
		dy: 1,
		label: "Below",
	},
	{
		dx: 1,
		dy: 1,
		label: "Below right",
	},
] as const;
