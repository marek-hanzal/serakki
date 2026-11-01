import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readTileActorVisualFx } from "~/tile-presentation/fx/readTileActorVisualFx";
import { readTileActorsFx } from "~/tile-presentation/fx/readTileActorsFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("selects each live face in priority order from committed facts without changing Item state", () => {
	const item = ItemSchema.parse({
		...studioTestConfig.items.water,
		ui: "detail",
		trigger: "open",
		lines: [],
		production: undefined,
		artwork: {
			materialUid: "base",
			scale: 0.8,
			alternatives: [
				{
					conditionUid: "sick",
					materialUid: "sick",
				},
				{
					conditionUid: "night",
					materialUid: "night",
				},
			],
		},
		counters: [
			{
				uid: "health",
				name: "health",
				title: "Health",
				initial: 10,
				min: 0,
				max: 10,
			},
		],
		ruleSets: [
			{
				uid: "sick",
				title: "Sick",
				rules: [
					{
						type: "counter",
						target: {
							type: "self",
						},
						counterUid: "health",
						max: 2,
					},
				],
			},
			{
				uid: "night",
				title: "Night",
				rules: [
					{
						type: "time",
						min: 1100,
						max: 300,
					},
				],
			},
		],
		conditions: [
			{
				uid: "sick",
				title: "Sick",
				ruleSets: [
					{
						ruleSetUid: "sick",
					},
				],
			},
			{
				uid: "night",
				title: "Night",
				ruleSets: [
					{
						ruleSetUid: "night",
					},
				],
			},
		],
	});
	const config = prepareGameConfigFn({
		...studioTestConfig,
		items: {
			[item.uid]: item,
		},
		materials: [
			"base",
			"sick",
			"night",
		].map((uid) => createTestMaterial(uid, `art:${uid}`)),
	});
	const game = {
		config,
		getResourceUrlFn: (uid: string) => `resource:${uid}`,
	};
	const space = readSpaceInstanceIdFn({
		spaceUid: "initial",
	});
	const runtime = RuntimeSchema.parse({
		time: 1200,
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: space,
		spaceUidByInstance: {
			[space]: "initial",
		},
		items: [
			1,
			10,
		].map((health, index) =>
			RuntimeItemSchema.parse({
				id: `wolf:${index}`,
				revision: `revision:${index}`,
				item,
				location: {
					scope: "board",
					space,
					position: {
						x: index,
						y: 0,
					},
				},
				counters: {
					health: {
						value: health,
						min: 0,
						max: 10,
					},
				},
			}),
		),
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {},
	});
	const before = structuredClone(runtime);
	const actors = Effect.runSync(
		readTileActorsFx({
			game,
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(
		actors.map(({ id, material }) => [
			id,
			material.definition.uid,
		]),
	).toEqual([
		[
			"wolf:0",
			"sick",
		],
		[
			"wolf:1",
			"night",
		],
	]);
	const subject = runtime.items[0];
	if (subject === undefined) throw new Error("Missing live fixture.");
	const detail = Effect.runSync(
		readTileActorVisualFx({
			game,
			item,
			subject: {
				item: subject,
				runtime,
			},
		}),
	);
	expect(detail.material).toEqual(actors[0]?.material);
	expect(detail.artworkScale).toBe(0.8);
	expect(detail.lighting).toEqual(item.lighting);
	// Ambient facts deliberately disagree: appearance must use its explicit committed snapshot.
	const daylight = {
		...runtime,
		time: 720,
		items: runtime.items.map((live) => ({
			...live,
			counters: {
				health: {
					value: 10,
					min: 0,
					max: 10,
				},
			},
		})),
	};
	const changed = Effect.runSync(
		readTileActorsFx({
			game,
			runtime: daylight,
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	);
	expect(changed.map(({ material }) => material.definition.uid)).toEqual([
		"base",
		"base",
	]);
	expect(changed.map(({ id }) => id)).toEqual(actors.map(({ id }) => id));
	const reference = Effect.runSync(
		readTileActorVisualFx({
			game,
			item,
		}),
	);
	expect(reference.material.definition.uid).toBe("base");
	expect(runtime).toEqual(before);
});
