import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { Deferred, Effect, Fiber, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { startFx } from "~/game-start/fx/startFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

describe("startFx", () => {
	it("initializes separate named Spaces with independent item identities and dimensions", () => {
		const config = GameConfigSchema.parse({
			...startTestConfig,
			spaces: [
				"start",
				"logs",
			].map((uid) => ({
				atmosphereUid: "atmosphere:default",
				uid,
				title: uid,
				width: 2,
				height: 1,
				board: [
					{
						itemUid: "log",
						x: 0,
						y: 0,
					},
				],
			})),
			start: {
				time: 360,
				currentSpaceUid: "start",
				initialSpaceUids: [
					"start",
					"logs",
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
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
			{
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "logs",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		]);
		expect(new Set(runtime.items.map((item) => item.id)).size).toBe(2);
		expect(runtime.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "start",
			})]: "start",
			[readSpaceInstanceIdFn({
				spaceUid: "logs",
			})]: "logs",
		});
		for (const space of [
			readSpaceInstanceIdFn({
				spaceUid: "start",
			}),
			readSpaceInstanceIdFn({
				spaceUid: "logs",
			}),
		]) {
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
					id: "runtime:existing",
					itemUid: "tree",
					location: {
						space: readSpaceInstanceIdFn({
							spaceUid: "start",
						}),
						position: {
							x: 0,
							y: 0,
						},
						scope: "board",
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
					atmosphereUid: "atmosphere:default",
					uid: "missing",
					title: "Missing",
					width: 2,
					height: 1,
					board: [
						{
							itemUid: "tree",
							x: 0,
							y: 0,
						},
						{
							itemUid: "missing",
							x: 1,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: "missing",
				initialSpaceUids: [
					"missing",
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
				const identityFx = yield* RuntimeIdentityFx;
				const first = yield* Effect.result(startFx()).pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Deferred.succeed(firstEntered, undefined).pipe(
							Effect.andThen(Deferred.await(releaseFirst)),
							Effect.andThen(identityFx),
						),
					),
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
