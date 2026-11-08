import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";

const startProps = {
	ownerItemId: "runtime:forge",
	productionUid: "line:forge:run",
} as const;

const prepareIdleOwnerInputsFx = Effect.fn("prepareIdleOwnerInputsFx")(function* () {
	const owner = yield* spawnItemFx({
		id: "runtime:forge",
		itemUid: "forge",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	for (let index = 0; index < 3; index++) {
		yield* spawnItemFx({
			id: `runtime:water:${index}`,
			itemUid: "water",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: index + 1,
					y: 0,
				},
			},
		});
	}

	yield* spawnItemFx({
		id: "runtime:tool",
		itemUid: "tool",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 4,
				y: 0,
			},
		},
	});
	return owner;
});

describe("removeItemRuntimeTransitionFx owner lifecycle", () => {
	it("rejects removing an owner with active paid work", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				const started = yield* startLineFx(startProps);
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const before = yield* readRuntimeFx();
				const attempt = yield* Effect.result(
					removeCheatItemFx({
						kind: "exact",
						item: {
							itemId: owner.id,
							revision: owner.revision,
						},
					}),
				);
				const after = yield* readRuntimeFx();
				return {
					after,
					attempt,
					before,
					started,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt) && result.started.type === "started") {
			expect(result.attempt.failure).toMatchObject({
				_tag: "JobOwnerBusyError",
				ownerItemId: startProps.ownerItemId,
				jobIds: [
					result.started.job.id,
				],
			});
		}
		expect(result.after).toEqual(result.before);
	});

	it("atomically removes one idle owner without relocating independent Board peers", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareIdleOwnerInputsFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const removed = yield* removeCheatItemFx({
					kind: "exact",
					item: {
						itemId: owner.id,
						revision: owner.revision,
					},
				});
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const runtime = yield* readRuntimeFx();
				return {
					removed,
					runtime,
					transition,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.removed.id).toBe(startProps.ownerItemId);
		expect(result.transition.events[0]).toEqual({
			type: GameEventEnumSchema.enum.ItemDisappeared,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			itemId: startProps.ownerItemId,
			itemUid: "forge",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		expect(result.transition.events.slice(1)).not.toHaveLength(0);
		expect(
			result.transition.events
				.slice(1)
				.some((event) => event.type === GameEventEnumSchema.enum.ItemDisappeared),
		).toBe(false);
		expect(result.runtime.items.some((item) => item.id === startProps.ownerItemId)).toBe(false);
		expect(result.runtime.items.filter((item) => item.item.uid === "water").length).toBe(3);
		expect(result.runtime.items.filter((item) => item.item.uid === "tool").length).toBe(1);
		expect(
			result.runtime.items
				.filter((item) => item.item.uid === "water" || item.item.uid === "tool")
				.every((item) => item.location.scope === "board"),
		).toBe(true);
	});

	it("serializes concurrent public cheat removals of one identity", async () => {
		let cheatsEnabled = false;

		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const item = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const attempts = yield* Effect.all(
					[
						Effect.result(
							removeCheatItemFx({
								kind: "exact",
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							}),
						),
						Effect.result(
							removeCheatItemFx({
								kind: "exact",
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							}),
						),
					],
					{
						concurrency: "unbounded",
					},
				);
				return {
					attempts,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.attempts.filter(Result.isSuccess)).toHaveLength(1);
		expect(result.attempts.filter(Result.isFailure)).toHaveLength(1);
		expect(result.runtime.items.some((item) => item.id === "runtime:water")).toBe(false);
	});
});
