import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { Deferred, Effect, Fiber, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startTestConfig, StartTestUids as U } from "~test/game-start/support/startTestConfig";
import { startFx } from "~/game-start/fx/startFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";

describe("startFx", () => {
	it("initializes separate named Spaces with independent item identities and dimensions", () => {
		const config = GameConfigSchema.parse({
			...startTestConfig,
			spaces: [
				{
					uid: U.start,
					title: "start",
				},
				{
					uid: U.logs,
					title: "logs",
				},
			].map(({ uid, title }) => ({
				atmosphereUid: U.atmosphere,
				uid,
				title,
				width: 2,
				height: 1,
				board: [
					{
						itemUid: U.log,
						x: 0,
						y: 0,
					},
				],
			})),
			start: {
				time: 360,
				currentSpaceUid: U.start,
				initialSpaceUids: [
					U.start,
					U.logs,
				],
			},
		});
		const runtime = Effect.runSync(
			startFx().pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(runtime.items).toHaveLength(2);
		expect(runtime.time).toBe(360);
		expect(runtime.items.map((item) => item.location)).toEqual([
			{
				space: readSpaceInstanceIdFn({
					spaceUid: U.start,
					spaces: runtime.spaces,
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
			{
				space: readSpaceInstanceIdFn({
					spaceUid: U.logs,
					spaces: runtime.spaces,
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		]);
		expect(new Set(runtime.items.map((item) => item.id)).size).toBe(2);
		expect(runtime.spaces).toEqual([
			{
				id: runtime.items[0].location.space,
				ownerId: 0,
				creatingDef: U.start,
				activeDef: U.start,
			},
			{
				id: runtime.items[1].location.space,
				ownerId: 0,
				creatingDef: U.logs,
				activeDef: U.logs,
			},
		]);
		for (const { id: space } of runtime.spaces) {
			expect(
				readBoardGeometryFn({
					config: prepareGameConfigFn(config),
					runtime,
					space,
				}),
			).toMatchObject({
				mask: [],
				width: 2,
				height: 1,
			});
		}
	});

	it("rejects an already populated runtime without changing it", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					itemUid: U.tree,
					spaceUid: U.start,
					position: {
						x: 0,
						y: 0,
					},
				});
				const before = yield* readRuntimeFx();
				const started = yield* Effect.result(startFx());
				const after = yield* readRuntimeFx();

				return {
					after,
					before,
					started,
				};
			}).pipe(
				useGameFx({
					config: startTestConfig,
				}),
			),
		);

		expect(Result.isFailure(result.started)).toBe(true);
		if (Result.isFailure(result.started)) {
			expect(result.started.failure).toMatchObject({
				_tag: "RuntimeNotEmptyError",
				itemCount: 2,
			});
		}
		expect(result.after).toBe(result.before);
	});

	it("rolls back the complete start when an initial Space item cannot resolve", () => {
		const config = GameConfigSchema.parse({
			...startTestConfig,
			spaces: [
				{
					atmosphereUid: U.atmosphere,
					uid: U.missingSpace,
					title: "Missing",
					width: 2,
					height: 1,
					board: [
						{
							itemUid: U.tree,
							x: 0,
							y: 0,
						},
						{
							itemUid: U.missingItem,
							x: 1,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: U.missingSpace,
				initialSpaceUids: [
					U.missingSpace,
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const started = yield* Effect.result(startFx());

				return {
					before,
					after: yield* transitions.read,
					started,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(Result.isFailure(result.started)).toBe(true);
		expect(result.after).toBe(result.before);
	});

	it("serializes concurrent start attempts against one empty runtime", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const firstEntered = yield* Deferred.make<void>();
				const releaseFirst = yield* Deferred.make<void>();
				const store = yield* RuntimeStoreFx;
				// Gate inside the actual write lock; the Store owns its allocator independently of callers.
				const firstStore: RuntimeStoreFx.Service = {
					...store,
					modifyEffectFx: (updateFx, onCommitFn) =>
						store.modifyEffectFx(
							(transition) =>
								Deferred.succeed(firstEntered, undefined).pipe(
									Effect.andThen(Deferred.await(releaseFirst)),
									Effect.andThen(updateFx(transition)),
								),
							onCommitFn,
						),
				};
				const first = yield* Effect.result(startFx()).pipe(
					Effect.provideService(RuntimeStoreFx, firstStore),
					Effect.forkChild,
				);
				yield* Deferred.await(firstEntered);
				const second = yield* Effect.result(startFx()).pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				yield* Deferred.succeed(releaseFirst, undefined);
				const attempts = [
					yield* Fiber.join(first),
					yield* Fiber.join(second),
				];
				const runtime = yield* readRuntimeFx();

				return {
					attempts,
					runtime,
				};
			}).pipe(
				useGameFx({
					config: startTestConfig,
				}),
			),
		);

		expect(result.attempts.filter(Result.isSuccess)).toHaveLength(1);
		expect(result.attempts.filter(Result.isFailure)).toHaveLength(1);
		expect(result.runtime.items).toHaveLength(1);
	});
});
