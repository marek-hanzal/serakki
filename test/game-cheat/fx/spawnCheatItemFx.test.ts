import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

describe("Cheat item spawning", () => {
	it("uses ordinary nearest-free Drop from occupied, masked and outside anchors and rolls back a full Board", () => {
		const config = createJobTestConfig();
		const space = readSpaceInstanceIdFn({
			spaceUid: "home",
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const locations = [];
				for (const position of [
					{
						x: 2,
						y: 1,
					},
					{
						x: 2,
						y: 1,
					},
					{
						x: 3,
						y: 1,
					},
					{
						x: 5,
						y: 1,
					},
				]) {
					const plan = yield* spawnCheatItemFx({
						itemUid: "water",
						origin: {
							space,
							position,
						},
					});
					locations.push(plan.spawn[0]?.location);
				}
				for (let remaining = 5; remaining > 0; remaining -= 1)
					yield* spawnCheatItemFx({
						itemUid: "water",
					});
				const beforeFull = yield* readRuntimeFx();
				const full = yield* Effect.result(
					spawnCheatItemFx({
						itemUid: "water",
						origin: {
							space,
							position: {
								x: 2,
								y: 1,
							},
						},
					}),
				);
				return {
					locations,
					beforeFull,
					full,
					afterFull: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.succeed(true),
					config: {
						...config,
						spaces: config.spaces.map((definition) => ({
							...definition,
							mask: [
								{
									x: 3,
									y: 1,
								},
							],
						})),
					},
				}),
			),
		);
		expect(result.locations).toEqual([
			{
				space,
				position: {
					x: 2,
					y: 1,
				},
			},
			{
				space,
				position: {
					x: 2,
					y: 0,
				},
			},
			{
				space,
				position: {
					x: 3,
					y: 0,
				},
			},
			{
				space,
				position: {
					x: 4,
					y: 1,
				},
			},
		]);
		expect(Result.isFailure(result.full)).toBe(true);
		if (Result.isFailure(result.full))
			expect(result.full.failure).toMatchObject({
				_tag: "PlacementUnavailableError",
				reason: "board:full",
			});
		expect(result.afterFull).toEqual(result.beforeFull);
	});
	it("authorizes standard Board placement only from the persisted Cheat mode", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const before = yield* readRuntimeFx();
				const disabled = yield* Effect.result(
					spawnCheatItemFx({
						itemUid: "water",
					}),
				);
				const afterDisabled = yield* readRuntimeFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const placement = yield* spawnCheatItemFx({
					itemUid: "water",
				});
				const afterSpawn = yield* readRuntimeFx();
				return {
					afterDisabled,
					afterSpawn,
					before,
					disabled,
					placement,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(Result.isFailure(result.disabled)).toBe(true);
		if (Result.isFailure(result.disabled)) {
			expect(result.disabled.failure).toMatchObject({
				_tag: "CheatModeDisabledError",
			});
		}
		expect(result.afterDisabled).toEqual(result.before);
		expect(result.placement.spawn).toHaveLength(1);
		expect(result.afterSpawn.items).toContainEqual(
			expect.objectContaining({
				item: expect.objectContaining({
					uid: "water",
				}),
			}),
		);
	});

	it("authorizes item removal from the current Game Cheat mode", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				yield* spawnCheatItemFx({
					itemUid: "water",
				});
				const spawnedRuntime = yield* readRuntimeFx();
				const spawned = spawnedRuntime.items.find((item) => item.item.uid === "water");
				if (spawned === undefined) return yield* Effect.die("Expected spawned Cheat item.");
				yield* Effect.sync(() => {
					cheatsEnabled = false;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const disabled = yield* Effect.result(
					removeCheatItemFx({
						kind: "exact",
						item: {
							itemId: spawned.id,
							revision: spawned.revision,
						},
					}),
				);
				const afterDisabled = yield* readRuntimeFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				yield* removeCheatItemFx({
					kind: "exact",
					item: {
						itemId: spawned.id,
						revision: spawned.revision,
					},
				});
				const afterRemoved = yield* readRuntimeFx();
				return {
					afterDisabled,
					afterRemoved,
					disabled,
					spawned,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(Result.isFailure(result.disabled)).toBe(true);
		if (Result.isFailure(result.disabled)) {
			expect(result.disabled.failure).toMatchObject({
				_tag: "CheatModeDisabledError",
			});
		}
		expect(result.afterDisabled.items).toContainEqual(result.spawned);
		expect(result.afterRemoved.items).not.toContainEqual(
			expect.objectContaining({
				id: result.spawned.id,
			}),
		);
	});
});
