import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	createLine,
	createOutput,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

export const ClockTestUids = {
	clock: 11,
	permit: 12,
	result: 13,
	expired: 14,
	initial: 21,
	home: 22,
	remote: 23,
	atmosphere: 41,
	hero: 42,
	line: 101,
	a: 102,
	manual: 103,
	automatic: 104,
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
	pulses: 203,
	fastCounter: 204,
	fastChance: 205,
	slowCounter: 206,
	slowChance: 207,
	first: 211,
	read: 212,
	last: 213,
	daytime: 1001,
	nighttime: 1003,
	notSelf: 1005,
	permitCondition: 1007,
	self: 1009,
} as const;
const U = ClockTestUids;

// Each synthetic Item owns a disjoint immutable Condition namespace.
const localLogicFn = (firstUid: number) =>
	({
		conditions: [
			{
				uid: firstUid + 4,
				title: "No Self",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: firstUid + 5,
					title: "No Self",
					not: false,
					children: [
						{
							type: "range",
							min: 1,
							not: true,
							query: {
								selector: {
									type: "item",
									itemUid: U.clock,
								},
								distance: "self",
							},
						},
					],
				},
			},
			...timeConditions({
				daytime: firstUid,
				daytimeRuleSet: firstUid + 1,
				nighttime: firstUid + 2,
				nighttimeRuleSet: firstUid + 3,
			}).conditions,
			{
				uid: firstUid + 6,
				title: "Permit exists",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: firstUid + 7,
					title: "Permit exists",
					children: [
						{
							type: "range",
							min: 1,
							not: false,
							query: {
								selector: {
									type: "item",
									itemUid: U.permit,
								},
								distance: "far",
							},
						},
					],
					not: false,
				},
			},
			{
				uid: firstUid + 8,
				title: "Clock is present",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: firstUid + 9,
					title: "Clock is present",
					children: [
						{
							type: "range",
							min: 1,
							not: false,
							query: {
								selector: {
									type: "item",
									itemUid: U.clock,
								},
								distance: "self",
							},
						},
					],
					not: false,
				},
			},
		],
	}) satisfies Pick<ItemSchema.Type, "conditions">;

export const createClockConfig = (
	overrides: Omit<Partial<ItemSchema.Type>, "interval"> & {
		interval?: Partial<IntervalSchema.Type>[];
	} = {},
	counters: GameConfigSchema.Type["counters"] = [],
) =>
	GameConfigSchema.parse({
		groups: [],
		counters,
		materials: [
			createTestMaterial(51, 61, "artwork:clock"),
			createTestMaterial(52, 62, "artwork:permit"),
			createTestMaterial(53, 63, "artwork:result"),
			createTestMaterial(54, 64, "artwork:expired"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: U.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
		},
		meta: {
			id: "game:clock",
			title: "Clock",
			defaultSpaceSize: {
				width: 6,
				height: 2,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				U.initial,
			],
		},
		items: {
			[U.clock]: {
				...createSimpleItem({
					uid: U.clock,
					title: "clock",
					materialUid: 51,
				}),
				ui: "production",

				production: {
					lines: [
						{
							...createLine({
								uid: U.line,
								outcome: createOutput([
									{
										itemUid: U.result,
									},
								]),
							}),
							uid: U.line,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
				...overrides,
				interval: (Object.hasOwn(overrides, "interval")
					? overrides.interval
					: [
							{},
						]
				)?.map((timer) =>
					timer.type !== undefined
						? {
								...timer,
								uid: timer.uid ?? U.interval,
								intervalMs: timer.intervalMs ?? 250,
							}
						: {
								uid: U.interval,
								intervalMs: 250,
								...timer,
								...createOutput([
									{
										itemUid: U.result,
									},
								]),
							},
				),

				...localLogicFn(1001),
			},
			[U.permit]: {
				...createSimpleItem({
					uid: U.permit,
					title: "permit",
					materialUid: 52,
				}),

				...localLogicFn(1101),
			},
			[U.result]: {
				...createSimpleItem({
					uid: U.result,
					title: "result",
					materialUid: 53,
				}),

				...localLogicFn(1201),
			},
			[U.expired]: {
				...createSimpleItem({
					uid: U.expired,
					title: "expired",
					materialUid: 54,
				}),

				...localLogicFn(1301),
			},
		},
		spaces: [
			{
				uid: U.initial,
				title: "initial",
				width: 6,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.home,
				title: "home",
				width: 6,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.remote,
				title: "remote",
				width: 6,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
	});
export const spawnClockItemFx = (itemUid: number = U.clock, x = 0, y = 0) =>
	spawnItemFx({
		itemUid,
		spaceUid: U.initial,
		position: {
			x,
			y,
		},
	});
export const tickClockFx = Effect.fn("tickClockFx")(function* (elapsedMs: number) {
	yield* advanceRuntimeElapsedFx({
		elapsedMs,
	});
	return yield* readRuntimeFx();
});
