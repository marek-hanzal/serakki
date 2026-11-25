import { Uids } from "../../world/constant/Uids";

const diagonal = {
	dx: -1,
	dy: 1,
};
const below = {
	dx: 0,
	dy: 1,
};
const right = {
	dx: 1,
	dy: 0,
};
const corner = [
	{
		...right,
		expect: "empty",
	},
	{
		dx: 0,
		dy: -1,
		expect: "empty",
	},
] as const;

const any = {
	type: "any",
} as const;
const marker = {
	type: "item",
	itemUid: Uids.reachMarker,
} as const;
const outsider = {
	type: "item",
	itemUid: Uids.target,
} as const;
const group = {
	type: "group",
	groupUid: Uids.reachGroup,
} as const;

const masks = [
	{
		title: "Open diagonal beside occupied bit 63",
		cells: [
			{
				...below,
				expect: any,
			},
			{
				...diagonal,
				expect: "empty",
			},
			...corner,
		],
		beforeMove: false,
		afterMove: true,
		requiredBeforeMove: true,
		requiredAfterMove: true,
	},
	{
		title: "Occupied diagonal with empty edges",
		cells: [
			{
				...diagonal,
				expect: any,
			},
			...corner,
		],
		beforeMove: true,
		afterMove: false,
		requiredBeforeMove: true,
		requiredAfterMove: false,
	},
	{
		title: "Occupied neighbor beyond the right edge",
		cells: [
			{
				...right,
				expect: any,
			},
		],
		beforeMove: false,
		afterMove: false,
		requiredBeforeMove: false,
		requiredAfterMove: false,
	},
] as const;

const typed = [
	{
		title: "Exact Item on the diagonal",
		cells: [
			{
				...diagonal,
				expect: marker,
			},
			...corner,
		],
		beforeMove: true,
		afterMove: false,
	},
	{
		title: "Exact Item below with a vacant diagonal",
		cells: [
			{
				...below,
				expect: outsider,
			},
			{
				...diagonal,
				expect: "empty",
			},
			...corner,
		],
		beforeMove: false,
		afterMove: true,
	},
	{
		title: "Group member on the diagonal",
		cells: [
			{
				...diagonal,
				expect: group,
			},
			...corner,
		],
		beforeMove: true,
		afterMove: false,
	},
	{
		title: "Group rejects the occupied cell below",
		cells: [
			{
				...below,
				expect: group,
			},
		],
		beforeMove: false,
		afterMove: false,
	},
	{
		title: "Wrong Item in the occupied cell below",
		cells: [
			{
				...below,
				expect: marker,
			},
		],
		beforeMove: false,
		afterMove: false,
	},
] as const;

/** Both Pattern evaluators read the reach Board's starting and relocated corner. */
export const PatternProbe = {
	masks,
	typed,
	gates: [
		...masks,
		...typed,
	].map(({ title, cells, beforeMove, afterMove }, index) => ({
		title,
		root: {
			type: "pattern" as const,
			cells: [
				...cells,
			],
		},
		conditionUid: Uids.firstPattern + 2 * index,
		counterUid: Uids.firstPattern + 2 * index + 1,
		beforeMove,
		afterMove,
	})),
} as const;
