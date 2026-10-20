import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { planDropPlacementFx } from "~/item-placement/fx/planDropPlacementFx";
import { readBoardSizeFn } from "~/game-runtime/fn/readBoardSizeFn";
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
	it("reuses one template in distinct spaces with independent identities and dimensions", () => {
		const config = GameConfigSchema.parse({
			...startTestConfig,
			templates: [
				{
					uid: "logs",
					title: "Logs",
					width: 2,
					height: 1,
					board: [
						{
							itemUid: "log",
							x: 0,
							y: 0,
						},
					],
				},
			],
			start: {
				currentSpace: 0,
				spaces: [
					{
						space: 0,
						templateUid: "logs",
					},
					{
						space: 1,
						templateUid: "logs",
					},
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
		expect(runtime.items.map((item) => item.location)).toEqual([
			{
				scope: "board",
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
			{
				scope: "board",
				space: 1,
				position: {
					x: 0,
					y: 0,
				},
			},
		]);
		expect(new Set(runtime.items.map((item) => item.id)).size).toBe(2);
		expect(runtime.templateUidBySpace).toEqual({
			0: "logs",
			1: "logs",
		});
		for (const space of [
			0,
			1,
		]) {
			expect(
				readBoardSizeFn({
					config: prepareGameConfigFn(config),
					runtime,
					space,
				}),
			).toEqual({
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
						space: 0,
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
				itemCount: 1,
			});
		}
		expect(result.after).toBe(result.before);
	});

	it("rolls back the complete start when a template item cannot resolve", () => {
		const config = GameConfigSchema.parse({
			...startTestConfig,
			templates: [
				{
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
				currentSpace: 0,
				spaces: [
					{
						space: 0,
						templateUid: "missing",
					},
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

it("rejects drops that fit project defaults but exceed the destination space capacity", () => {
	const config = GameConfigSchema.parse({
		...startTestConfig,
		templates: [
			{
				uid: "tiny",
				title: "Tiny",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid: "tiny",
				},
			],
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const runtime = yield* startFx();
			return yield* Effect.result(
				planDropPlacementFx({
					runtime,
					origin: {
						scope: "board",
						space: 0,
						position: {
							x: 0,
							y: 0,
						},
					},
					drop: {
						type: "item",
						itemUid: "log",
						quantity: 2,
						placement: "drop",
					},
				}),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toMatchObject({
			_tag: "PlacementUnavailableError",
			remainingQuantity: 1,
		});
});
