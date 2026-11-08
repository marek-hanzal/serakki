import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { CheatItemPositionUnavailableError } from "~/game-cheat/error/CheatItemPositionUnavailableError";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

describe("Cheat item spawning", () => {
	it("places an explicit item only at its requested free cell and leaves rejected cells unchanged", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const placed = yield* spawnCheatItemFx({
					itemUid: "water",
					exactLocation: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 2,
							y: 1,
						},
					},
				});
				const afterPlaced = yield* readRuntimeFx();
				const occupied = yield* Effect.result(
					spawnCheatItemFx({
						itemUid: "water",
						exactLocation: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 2,
								y: 1,
							},
						},
					}),
				);
				const afterOccupied = yield* readRuntimeFx();
				const outside = yield* Effect.result(
					spawnCheatItemFx({
						itemUid: "water",
						exactLocation: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 5,
								y: 1,
							},
						},
					}),
				);
				const masked = yield* Effect.result(
					spawnCheatItemFx({
						itemUid: "water",
						exactLocation: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 3,
								y: 1,
							},
						},
					}),
				);
				return {
					placed,
					masked,
					afterPlaced,
					occupied,
					afterOccupied,
					outside,
					afterOutside: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: (() => {
						const config = createJobTestConfig();
						return {
							...config,
							spaces: config.spaces.map((space) => ({
								...space,
								mask: [
									{
										x: 3,
										y: 1,
									},
								],
							})),
						};
					})(),
				}),
			),
		);
		expect(result.placed.spawn).toHaveLength(1);
		expect(result.placed.spawn[0]?.location).toEqual({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 2,
				y: 1,
			},
		});
		expect(Result.isFailure(result.occupied)).toBe(true);
		if (Result.isFailure(result.occupied))
			expect(result.occupied.failure).toMatchObject({
				_tag: "CheatItemPositionUnavailableError",
				reason: "occupied",
			} satisfies Partial<CheatItemPositionUnavailableError>);
		expect(Result.isFailure(result.outside)).toBe(true);
		if (Result.isFailure(result.outside))
			expect(result.outside.failure).toMatchObject({
				_tag: "CheatItemPositionUnavailableError",
				reason: "out-of-bounds",
			} satisfies Partial<CheatItemPositionUnavailableError>);
		expect(Result.isFailure(result.masked)).toBe(true);
		if (Result.isFailure(result.masked))
			expect(result.masked.failure).toMatchObject({
				_tag: "CheatItemPositionUnavailableError",
				reason: "disabled",
			});
		expect(result.afterOccupied).toEqual(result.afterPlaced);
		expect(result.afterOutside).toEqual(result.afterPlaced);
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
				command: "spawn-item",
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
				command: "remove-item",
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
