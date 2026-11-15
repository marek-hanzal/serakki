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
import {
	studioTestConfig,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("selects each live face in priority order from committed facts without changing Item state", () => {
	const sickCondition = 1101;
	const sickRules = 1102;
	const nightCondition = 1111;
	const nightRules = 1112;
	const healthCounter = 1201;
	const baseMaterial = 1301;
	const sickMaterial = 1302;
	const nightMaterial = 1303;
	const item = ItemSchema.parse({
		...studioTestConfig.items[U.water],
		ui: "detail",
		trigger: "open",

		production: undefined,
		artwork: {
			materialUid: baseMaterial,
			scale: 0.8,
			alternatives: [
				{
					conditionUid: sickCondition,
					materialUid: sickMaterial,
				},
				{
					conditionUid: nightCondition,
					materialUid: nightMaterial,
				},
			],
		},
		counters: [
			{
				uid: healthCounter,
				initial: 10,
				min: 0,
				max: 10,
			},
		],
		conditions: [
			{
				uid: sickCondition,
				title: "Sick",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: sickRules,
					title: "Sick",
					children: [
						{
							type: "counter",
							counterUid: healthCounter,
							max: 2,
						},
					],
					not: false,
				},
			},
			{
				uid: nightCondition,
				title: "Night",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: nightRules,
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
		counters: [
			{
				uid: healthCounter,
				title: "Health",
			},
		],
		items: {
			[item.uid]: item,
		},
		materials: [
			{
				uid: baseMaterial,
				artworkUid: 1401,
				title: "base",
			},
			{
				uid: sickMaterial,
				artworkUid: 1402,
				title: "sick",
			},
			{
				uid: nightMaterial,
				artworkUid: 1403,
				title: "night",
			},
		].map(({ uid, artworkUid, title }) => createTestMaterial(uid, artworkUid, title)),
		groups: [],
	});
	const space = 1;
	const runtime = RuntimeSchema.parse({
		time: 1200,
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: space,
		spaces: [
			{
				id: space,
				ownerId: 0,
				creatingDef: U.initial,
				activeDef: U.initial,
			},
		],
		items: [
			{
				id: 2,
				revision: 3,
				health: 1,
				x: 0,
			},
			{
				id: 4,
				revision: 5,
				health: 10,
				x: 1,
			},
		].map(({ id, revision, health, x }) =>
			RuntimeItemSchema.parse({
				id,
				revision,
				item,
				location: {
					space,
					position: {
						x,
						y: 0,
					},
				},
				counters: {
					[healthCounter]: {
						min: 0,
						max: 10,
						value: health,
					},
				},
			}),
		),
		jobs: [],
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
			runtime.items[0]!.id,
			sickMaterial,
		],
		[
			runtime.items[1]!.id,
			nightMaterial,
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
						revision: 6,
						counters: {
							[healthCounter]: {
								min: 0,
								max: 10,
								value: 2,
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
				[healthCounter]: {
					min: 0,
					max: 10,
					value: 10,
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
		baseMaterial,
		baseMaterial,
	]);
	expect(changed.map(({ id }) => id)).toEqual(actors.map(({ id }) => id));
	const removed = Effect.runSync(
		readGameDetailViewFx({
			runtime,
			watchId: 2,
			subject: {
				kind: "removed",
				snapshot: subject,
				removedAtSequence: 3,
			},
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(removed.materialUid).toBe(baseMaterial);
	expect(runtime).toEqual(before);
});
