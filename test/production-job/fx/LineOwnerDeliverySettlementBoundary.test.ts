import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

const baseItem = (id: string) => ({
	uid: id,

	title: id,
	description: id,
	ui: "production" as const,
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const makeLine = (lineUid: string) => ({
	...constantLineConditions,
	uid: lineUid,
	title: lineUid,
	description: lineUid,
	input: [
		{
			type: "materials" as const,
			query: {
				distance: "far" as const,
				selector: {
					type: "item" as const,
					itemUid: "material",
				},
			},
			quantity: {
				min: 2,
				max: 2,
			},
		},
	],
});

const config = GameConfigSchema.parse({
	materials: [
		"material",
		"producer",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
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
		id: "game:line-owner-delivery-boundary",
		title: "Line owner delivery boundary",
		board: {
			width: 4,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		material: {
			...constantConditions,
			...baseItem("material"),
			lines: [],
		},
		producer: {
			...constantConditions,
			...baseItem("producer"),

			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: "line:producer",
						lineUid: "line:producer",
						runtimeMs: 1000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			lines: [
				makeLine("line:producer"),
			],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 4,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const boardLocation = (x: number) =>
	({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	}) as const;

const spawnScenarioFx = Effect.fn("spawnLineOwnerDeliveryBoundaryScenarioFx")(function* () {
	const ownerKind = "producer";
	const ownerItemId = `runtime:${ownerKind}`;
	const lineUid = `line:${ownerKind}`;
	yield* spawnItemFx({
		id: ownerItemId,
		itemUid: ownerKind,
		location: boardLocation(0),
	});
	yield* spawnItemFx({
		id: "runtime:material:a",
		itemUid: "material",
		location: boardLocation(1),
	});
	yield* spawnItemFx({
		id: "runtime:material:b",
		itemUid: "material",
		location: boardLocation(2),
	});
	return {
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: lineUid,
		}),
		ownerItemId,
	};
});

describe("line-owner delivery settlement boundary", () => {
	it("starts queued work in the same Tick that canonical deliveries arrive", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const ids = yield* spawnScenarioFx();
				const request = yield* enqueueLineFx(ids);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs,
				});
				const traveling = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs * 2,
				});
				const approaching = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs,
				});
				return {
					finished: yield* readRuntimeFx(),
					finishedTransition: yield* (yield* CommittedTransitionsFx).read,
					ids,
					request,
					approaching,
					traveling,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.traveling.jobs).toEqual([]);
		expect(result.traveling.jobQueue).toEqual([
			{
				...result.request,
				materialSelected: true,
			},
		]);
		expect(
			result.traveling.items.flatMap((item) =>
				item.location.scope === "delivery"
					? [
							item.location.remainingDurationMs,
						]
					: [],
			),
		).toEqual([
			300,
			300,
		]);
		expect(result.approaching.jobs).toEqual([]);
		expect(result.approaching.jobQueue).toEqual([
			{
				...result.request,
				materialSelected: true,
			},
		]);
		expect(result.approaching.items.some((item) => item.location.scope === "delivery")).toBe(
			true,
		);
		expect(result.finished.items.some((item) => item.location.scope === "delivery")).toBe(
			false,
		);
		expect(result.finished.jobQueue).toEqual([]);
		expect(result.finished.jobs).toEqual([
			expect.objectContaining({
				executionUid: result.ids.executionUid,
				ownerItemId: result.ids.ownerItemId,
			}),
		]);
		expect(result.finishedTransition.events).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					type: "job:started",
				}),
			]),
		);
	});
});
