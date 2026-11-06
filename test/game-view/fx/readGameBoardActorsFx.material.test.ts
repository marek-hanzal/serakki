import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readGameDetailViewFx } from "~/game-view/fx/readGameDetailViewFx";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("selects each live face in priority order from committed facts without changing Item state", () => {
	const item = ItemSchema.parse({
		...studioTestConfig.items.water,
		ui: "detail",
		trigger: "open",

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
				title: "Health",
				initial: 10,
				min: {
					base: 0,
				},
				max: {
					base: 10,
				},
			},
		],
		conditions: [
			{
				uid: "sick",
				title: "Sick",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "sick",
					title: "Sick",
					children: [
						{
							type: "counter",
							target: {
								type: "self",
							},
							counterUid: "health",
							max: 2,
						},
					],
					not: false,
				},
			},
			{
				uid: "night",
				title: "Night",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "night",
					title: "Night",
					children: [
						{
							type: "time",
							min: 1100,
							max: 300,
						},
					],
					not: false,
				},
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
		readGameBoardActorsFx({
			runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	);
	expect(
		actors.map(({ id, materialUid }) => [
			id,
			materialUid,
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
	const counterChanged = {
		...runtime,
		items: runtime.items.map((live) =>
			live.id === subject.id
				? {
						...live,
						revision: "counter-updated",
						counters: {
							health: {
								value: 2,
								min: 0,
								max: 10,
							},
						},
					}
				: live,
		),
	};
	expect(
		Effect.runSync(
			readGameBoardActorsFx({
				runtime: counterChanged,
			}).pipe(
				Effect.provideService(GameConfigFx, config),
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(counterChanged),
				}),
			),
		),
	).toEqual(actors);
	const detail = Effect.runSync(
		readGameDetailViewFx({
			runtime,
			watchId: 1,
			subject: {
				kind: "instance",
				itemId: subject.id,
			},
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(detail.materialUid).toEqual(actors[0]?.materialUid);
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
		readGameBoardActorsFx({
			runtime: daylight,
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	);
	expect(changed.map(({ materialUid }) => materialUid)).toEqual([
		"base",
		"base",
	]);
	expect(changed.map(({ id }) => id)).toEqual(actors.map(({ id }) => id));
	const reference = Effect.runSync(
		readGameDetailViewFx({
			runtime,
			watchId: 2,
			subject: {
				kind: "definition",
				itemUid: item.uid,
			},
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(reference.materialUid).toBe("base");
	expect(runtime).toEqual(before);
});
