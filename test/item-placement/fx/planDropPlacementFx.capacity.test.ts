import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Random, Result } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { planDropPlacementFx } from "~/item-placement/fx/planDropPlacementFx";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import {
	PlacementTestUids as U,
	boardLocation,
	placementTestConfig,
} from "~test/item-placement/support/placementTestConfig";
it("rejects insufficient enabled-cell capacity before allocating identities", () => {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...placementTestConfig,
			spaces: placementTestConfig.spaces.map((space) => ({
				...space,
				width: 5,
				mask: [
					{
						x: 4,
						y: 0,
					},
				],
			})),
		}),
	);
	Effect.runSync(
		Effect.gen(function* () {
			const allocator = yield* makeRuntimeIdAllocatorFx();
			yield* Effect.gen(function* () {
				const home = yield* allocator.issue;
				const remote = yield* allocator.issue;
				const items = yield* Effect.forEach(
					[
						boardLocation(0, home),
						boardLocation(1, home),
						boardLocation(3, remote),
					],
					(location) =>
						Effect.gen(function* () {
							return yield* createRuntimeItemFx({
								id: yield* allocator.issue,
								item: config.itemById.get(U.origin)!,
								location,
							});
						}),
				);
				const runtime = {
					cheats: {
						everEnabled: false,
						speedUpGameplay: false,
					},
					entrySeen: false,
					time: 720,
					currentSpace: home,
					spaces: [
						{
							id: home,
							ownerId: 0,
							creatingDef: U.home,
							activeDef: U.home,
						},
						{
							id: remote,
							ownerId: 0,
							creatingDef: U.remote,
							activeDef: U.remote,
						},
					],
					jobs: [],
					items,
				} satisfies RuntimeSchema.Type;
				const before = structuredClone(runtime);
				const cursor = yield* allocator.readCursor;
				const props = {
					drop: {
						type: "item" as const,
						itemUid: U.boardOnly,
						placement: "drop" as const,
						quantity: 2,
					},
					origin: boardLocation(0, home),
					runtime,
				};
				const rejected = yield* Effect.result(
					planDropPlacementFx({
						...props,
						drop: {
							...props.drop,
							quantity: 3,
						},
					}),
				);
				expect(Result.isFailure(rejected)).toBe(true);
				if (Result.isFailure(rejected))
					expect(rejected.failure).toMatchObject({
						_tag: "PlacementUnavailableError",
						reason: "board:full",
					});
				expect(yield* allocator.readCursor).toBe(cursor);
				const accepted = yield* planDropPlacementFx(props);
				expect(accepted.spawn.map((item) => item.location)).toEqual([
					boardLocation(2, home),
					boardLocation(3, home),
				]);
				expect(yield* allocator.readCursor).toBe(cursor + 4);
				expect(runtime).toEqual(before);
			}).pipe(
				Effect.provideService(GameConfigFx, config),
				Effect.provideService(RuntimeIdAllocatorFx, allocator),
			);
		}),
	);
});
it("places one random spawn on enabled cells beyond occupants with exact entropy", () => {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...placementTestConfig,
			counters: placementTestConfig.counters,
			meta: {
				...placementTestConfig.meta,
				defaultSpaceSize: {
					width: 3,
					height: 3,
				},
			},
			spaces: placementTestConfig.spaces.map((space) => ({
				...space,
				width: 3,
				height: 3,
				mask: [
					{
						x: 0,
						y: 1,
					},
				],
			})),
			groups: [],
		}),
	);
	Effect.runSync(
		Effect.gen(function* () {
			const allocator = yield* makeRuntimeIdAllocatorFx();
			yield* Effect.gen(function* () {
				const home = yield* allocator.issue;
				const origin = {
					space: home,
					position: {
						x: 1,
						y: 1,
					},
				};
				const items = yield* Effect.forEach(
					[
						origin,
						boardLocation(1, home),
					],
					(location) =>
						Effect.gen(function* () {
							return yield* createRuntimeItemFx({
								id: yield* allocator.issue,
								item: config.itemById.get(U.origin)!,
								location,
							});
						}),
				);
				const runtime = {
					cheats: {
						everEnabled: false,
						speedUpGameplay: false,
					},
					entrySeen: false,
					time: 720,
					currentSpace: home,
					spaces: [
						{
							id: home,
							ownerId: 0,
							creatingDef: U.home,
							activeDef: U.home,
						},
					],
					jobs: [],
					items,
				} satisfies RuntimeSchema.Type;
				const before = structuredClone(runtime);
				const cursor = yield* allocator.readCursor;
				const plan = yield* planDropPlacementFx({
					drop: {
						type: "item",
						itemUid: U.boardOnly,
						placement: "random",
						quantity: 1,
					},
					origin,
					runtime,
				});
				expect(plan.spawn).toEqual([
					expect.objectContaining({
						id: cursor + 1,
						revision: cursor + 2,
						location: {
							space: home,
							position: {
								x: 2,
								y: 1,
							},
						},
					}),
				]);
				expect(yield* Random.next).toBe(0.123);
				expect(yield* allocator.readCursor).toBe(cursor + 2);
				expect(runtime).toEqual(before);
			}).pipe(
				Effect.provideService(GameConfigFx, config),
				Effect.provideService(RuntimeIdAllocatorFx, allocator),
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						4 / 9,
						0.123,
					]),
				),
			);
		}),
	);
});
