import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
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

const localLogic = {
	conditions: [
		{
			uid: "condition:clock:not-self",
			title: "No Self",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:clock:not-self",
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
								itemUid: "clock",
							},
							distance: "self",
						},
					},
				],
			},
		},
		...timeConditions.conditions,
		{
			uid: "condition:clock:permit",
			title: "Permit exists",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:clock:permit",
				title: "Permit exists",
				children: [
					{
						type: "range",
						min: 1,
						not: false,
						query: {
							selector: {
								type: "item",
								itemUid: "permit",
							},
							distance: "far",
						},
					},
				],
				not: false,
			},
		},
		{
			uid: "condition:clock:self",
			title: "Clock is present",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:clock:self",
				title: "Clock is present",
				children: [
					{
						type: "range",
						min: 1,
						not: false,
						query: {
							selector: {
								type: "item",
								itemUid: "clock",
							},
							distance: "self",
						},
					},
				],
				not: false,
			},
		},
	],
} satisfies Pick<ItemSchema.Type, "conditions">;

export const createClockConfig = (
	overrides: Omit<Partial<ItemSchema.Type>, "lifetime" | "interval"> & {
		lifetime?: Partial<LifetimeSchema.Type>;
		interval?: Partial<IntervalSchema.Type>;
	} = {},
) =>
	GameConfigSchema.parse({
		materials: [
			"clock",
			"permit",
			"result",
			"expired",
		].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					frames: [],
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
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
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
		items: {
			clock: {
				...timeConditions,
				...createSimpleItem("clock"),
				ui: "production",

				production: {
					maxQueueSize: 3,
					defaultLineUid: "b",
					lines: [
						{
							...createLine({
								uid: "b",
								outcome: createOutput([
									{
										itemUid: "result",
									},
								]),
							}),
							uid: "b",
							runtimeMs: {
								base: 100,
							},
							ui: "default",
						},
					],
				},
				...overrides,
				interval:
					overrides.interval?.type === "sequence" ||
					(Object.hasOwn(overrides, "interval") && overrides.interval === undefined)
						? overrides.interval
						: {
								intervalMs: 250,
								lines: [
									{
										...createLine({
											uid: "a",
											outcome: createOutput([
												{
													itemUid: "result",
												},
											]),
										}),
										weight: 1,
									},
								],
								...overrides.interval,
							},

				...localLogic,
			},
			permit: {
				...timeConditions,
				...createSimpleItem("permit"),

				...localLogic,
			},
			result: {
				...timeConditions,
				...createSimpleItem("result"),

				...localLogic,
			},
			expired: {
				...timeConditions,
				...createSimpleItem("expired"),

				...localLogic,
			},
		},
		spaces: [
			{
				uid: "initial",
				title: "initial",
				width: 6,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "home",
				title: "home",
				width: 6,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "remote",
				title: "remote",
				width: 6,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});
export const spawnClockItemFx = (itemId = "clock", x = 0, y = 0) =>
	spawnItemFx({
		id: `runtime:${itemId}`,
		itemUid: itemId,

		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
			position: {
				x,
				y,
			},
		},
	});
export const tickClockFx = Effect.fn("tickClockFx")(function* (elapsedMs: number) {
	yield* advanceRuntimeElapsedFx({
		elapsedMs,
	});
	return yield* readRuntimeFx();
});
