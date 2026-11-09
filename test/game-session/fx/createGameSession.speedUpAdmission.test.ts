import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const lineUid = "line:forge:run";

const prepareOwnerFx = Effect.fn("prepareOwnerFx")(function* ({
	id,
	y,
}: {
	readonly id: string;
	readonly y: number;
}) {
	const owner = yield* spawnItemFx({
		id: `runtime:forge:${id}`,
		itemUid: "forge",
		location: {
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y,
			},
		},
	});
	for (let index = 0; index < 3; index += 1) {
		yield* spawnItemFx({
			id: `runtime:water:${id}:${index}`,
			itemUid: "water",
			location: {
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: index + 1,
					y,
				},
			},
		});
	}
	yield* spawnItemFx({
		id: `runtime:tool:${id}`,
		itemUid: "tool",
		location: {
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 4,
				y,
			},
		},
	});
	return owner;
});

describe("GameSession Speed up admission", () => {
	it("admits independent owner jobs before one shared Tick settles them", async () => {
		let cheatsEnabled = false;

		const session = await createTestGameSession({
			cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		await Effect.runPromise(session.runFx(startFx()));

		try {
			await Effect.runPromise(
				session.runFx(
					Effect.gen(function* () {
						yield* setSpeedUpGameplayFx({
							enabled: true,
						});
						yield* Effect.sync(() => {
							cheatsEnabled = true;
						}).pipe(Effect.andThen(markCheatsEnabledFx()));
					}),
				),
			);
			const first = await Effect.runPromise(
				session.runFx(
					prepareOwnerFx({
						id: "first",
						y: 0,
					}),
				),
			);
			const second = await Effect.runPromise(
				session.runFx(
					prepareOwnerFx({
						id: "second",
						y: 1,
					}),
				),
			);

			await Promise.all([
				Effect.runPromise(
					session.runFx(
						startLineFx({
							ownerItemId: first.id,
							productionUid: lineUid,
						}),
					),
				),
				Effect.runPromise(
					session.runFx(
						startLineFx({
							ownerItemId: second.id,
							productionUid: lineUid,
						}),
					),
				),
			]);

			expect(
				session
					.getSnapshotFn()
					.jobs.map(({ ownerItemId }) => ownerItemId)
					.sort(),
			).toEqual(
				[
					first.id,
					second.id,
				].sort(),
			);

			await Effect.runPromise(
				session.runFx(
					advanceRuntimeElapsedFx({
						elapsedMs: SimulationStepMs * 10,
					}),
				),
			);
			expect(session.getSnapshotFn().jobs).toEqual([]);
		} finally {
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	});
});
