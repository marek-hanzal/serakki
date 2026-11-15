import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { startTestConfig, StartTestUids } from "~test/game-start/support/startTestConfig";

const config = prepareGameConfigFn(startTestConfig);

const spaceIds = {
	start: 100,
	remote: 101,
} as const;

const runtimeWithIdsFn = (ids: readonly number[]) =>
	RuntimeSchema.parse({
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: spaceIds.start,
		spaces: [
			{
				id: spaceIds.start,
				ownerId: 0,
				creatingDef: StartTestUids.start,
				activeDef: StartTestUids.start,
			},
			{
				id: spaceIds.remote,
				ownerId: 0,
				creatingDef: StartTestUids.remote,
				activeDef: StartTestUids.remote,
			},
		],
		items: ids.map((id, index) => ({
			id,
			item: startTestConfig.items[StartTestUids.tree],
			revision: 1000 + index,
			location: {
				space: index < 6 ? spaceIds.start : spaceIds.remote,
				position: {
					x: index % 3,
					y: Math.floor((index % 6) / 3),
				},
			},
		})),
		jobs: [],
	});

it.each([
	0,
	7,
])("accepts %i distinct runtime identities across Spaces", (count) => {
	const runtime = runtimeWithIdsFn(
		Array.from(
			{
				length: count,
			},
			(_, index) => 200 + index,
		),
	);
	const before = structuredClone(runtime);
	const result = Effect.runSync(
		checkRuntimeFx({
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);

	expect(result.issues).toEqual([]);
	expect(runtime).toEqual(before);
});

it("reports each duplicated identity once in first-occurrence order, without sorting or changing it", () => {
	const runtime = runtimeWithIdsFn([
		4_294_967_299,
		7,
		2,
		2,
		4_294_967_297,
		7,
		2,
		4_294_967_299,
		9,
		4_294_967_297,
		4,
	]);
	const before = structuredClone(runtime);
	const result = Effect.runSync(
		checkRuntimeFx({
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);

	expect(result.issues).toEqual([
		{
			type: "item:id:duplicate",
			itemId: 4_294_967_299,
		},
		{
			type: "item:id:duplicate",
			itemId: 7,
		},
		{
			type: "item:id:duplicate",
			itemId: 2,
		},
		{
			type: "item:id:duplicate",
			itemId: 4_294_967_297,
		},
	]);
	expect(runtime).toEqual(before);
});

it("checks each cell and refreshes geometry when the same instance switches definition", () => {
	const loaded = {
		...config,
		spaces: config.spaces.map((space) =>
			space.uid === StartTestUids.remote
				? {
						...space,
						width: 1,
						height: 1,
					}
				: space,
		),
	};
	const runtime = runtimeWithIdsFn([
		201,
		202,
	]);
	const rebound = {
		...runtime,
		spaces: runtime.spaces.map((row) =>
			row.id === runtime.currentSpace
				? {
						...row,
						activeDef: StartTestUids.remote,
					}
				: row,
		),
	};
	const checkFx = (snapshot: RuntimeSchema.Type) =>
		checkRuntimeFx({
			runtime: snapshot,
		}).pipe(Effect.provideService(GameConfigFx, loaded));
	Effect.runSync(
		Effect.gen(function* () {
			expect((yield* checkFx(runtime)).issues).toEqual([]);
			expect((yield* checkFx(rebound)).issues).toEqual([
				{
					type: "location:unavailable",
					itemId: 202,
					location: runtime.items[1].location,
				},
			]);
			expect((yield* checkFx(runtime)).issues).toEqual([]);
			const collision = {
				...rebound,
				items: [
					...rebound.items,
					{
						...rebound.items[1],
						id: 303,
					},
					{
						...rebound.items[0],
						id: 301,
					},
					{
						...rebound.items[0],
						id: 302,
					},
				],
			};
			const before = structuredClone(collision);
			expect((yield* checkFx(collision)).issues).toEqual([
				{
					type: "location:occupied",
					itemIds: [
						201,
						301,
						302,
					],
					location: runtime.items[0].location,
				},
				{
					type: "location:occupied",
					itemIds: [
						202,
						303,
					],
					location: runtime.items[1].location,
				},
				{
					type: "location:unavailable",
					itemId: 202,
					location: runtime.items[1].location,
				},
				{
					type: "location:unavailable",
					itemId: 303,
					location: runtime.items[1].location,
				},
			]);
			expect(collision).toEqual(before);
		}),
	);
});
