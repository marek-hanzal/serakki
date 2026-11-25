import { Uids } from "../../world/constant/Uids";

const marker = {
	type: "item",
	itemUid: Uids.reachMarker,
} as const;
const member = {
	type: "group",
	groupUid: Uids.reachGroup,
} as const;
const any = {
	type: "any",
} as const;

// The origin belongs to the Group and the outsider belongs only to Any.
const queries = [
	{
		distance: "close",
		selector: marker,
		beforeMove: 1,
		afterMove: 0,
	},
	{
		distance: "near",
		selector: marker,
		beforeMove: 0,
		afterMove: 1,
	},
	{
		distance: "near-close",
		selector: marker,
		beforeMove: 1,
		afterMove: 1,
	},
	{
		distance: "near",
		selector: member,
		beforeMove: 1,
		afterMove: 2,
	},
	{
		distance: "near-close",
		selector: member,
		beforeMove: 2,
		afterMove: 2,
	},
	{
		distance: "near-close",
		selector: any,
		beforeMove: 3,
		afterMove: 3,
	},
	{
		distance: "self",
		selector: marker,
		beforeMove: 0,
		afterMove: 0,
	},
	{
		distance: "self",
		selector: member,
		beforeMove: 1,
		afterMove: 1,
	},
	{
		distance: "far",
		selector: marker,
		beforeMove: 2,
		afterMove: 2,
	},
	{
		distance: "far",
		selector: member,
		beforeMove: 3,
		afterMove: 3,
	},
] as const;

/** One top-right corner distinguishes the two rings, the origin and the high occupancy bit. */
export const ReachProbe = {
	width: 64,
	height: 3,
	origin: {
		x: 63,
		y: 0,
	},
	adjacent: {
		x: 62,
		y: 1,
	},
	outer: {
		x: 63,
		y: 2,
	},
	companion: {
		x: 61,
		y: 0,
	},
	outsider: {
		x: 63,
		y: 1,
	},
	distant: {
		x: 60,
		y: 0,
	},
	// A typed read beyond the right edge must not wrap into this occupied cell.
	nextRow: {
		x: 0,
		y: 1,
	},
	ranges: queries
		.flatMap(({ distance, selector, beforeMove, afterMove }) =>
			[
				...new Set([
					beforeMove,
					afterMove,
				]),
			].map((count) => ({
				query: {
					distance,
					selector,
				},
				count,
				beforeMove,
				afterMove,
			})),
		)
		.map((range, index) => ({
			...range,
			title: `${range.query.selector.type} ${range.query.distance} count ${range.count}`,
			conditionUid: Uids.firstReachRange + 2 * index,
			counterUid: Uids.firstReachRange + 2 * index + 1,
		})),
} as const;
