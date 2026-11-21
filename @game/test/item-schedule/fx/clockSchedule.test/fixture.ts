import type { z } from "zod";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const ClockTestUids = {
	clock: 11,
	permit: 12,
	result: 13,
	expired: 14,
	initial: 21,
	home: 22,
	line: 101,
	manual: 103,
	work: 105,
	interval: 111,
	phase: 112,
	pulse: 113,
	permitPhase: 121,
	resultPhase: 131,
	fast: 141,
	slow: 142,
	hits: 201,
	ready: 202,
	fastCounter: 204,
	fastChance: 205,
	slowCounter: 206,
	slowChance: 207,
	first: 211,
	read: 212,
	last: 213,
	permitCondition: 1007,
	self: 1009,
} as const;
const U = ClockTestUids;

const rangeConditionFn = (uid: number, itemUid: number, distance: "far" | "self") => ({
	uid,
	title: String(uid),
	root: {
		type: "range" as const,
		min: 1,
		query: {
			selector: {
				type: "item" as const,
				itemUid,
			},
			distance,
		},
	},
});

/**
 * One Clock owner whose overrides author its Intervals; Permit, Result and Expired are plain.
 * `board` places `[itemUid, x]` pairs on row 0 of the initial Space.
 */
export const createClockConfig = (
	overrides: Partial<z.input<typeof ItemSchema>> = {},
	counters: z.input<typeof CounterSchema>[] = [],
	board: readonly (readonly [
		number,
		number,
	])[] = [
		[
			U.clock,
			0,
		],
	],
) =>
	createTestConfigFn({
		counters,
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				U.initial,
			],
		},
		items: [
			{
				uid: U.clock,
				ui: "production",
				conditions: [
					rangeConditionFn(U.permitCondition, U.permit, "far"),
					rangeConditionFn(U.self, U.clock, "self"),
				],
				...overrides,
			},
			{
				uid: U.permit,
			},
			{
				uid: U.result,
			},
			{
				uid: U.expired,
			},
		],
		spaces: [
			U.initial,
			U.home,
		].map((uid) => ({
			uid,
			width: 6,
			height: 2,
			board:
				uid === U.initial
					? board.map(([itemUid, x]) => ({
							itemUid,
							x,
							y: 0,
						}))
					: [],
		})),
	});
