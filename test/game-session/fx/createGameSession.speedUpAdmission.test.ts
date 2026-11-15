import { startFx } from "~/game-start/fx/startFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const lineUid = U.line;

const prepareOwnerFx = Effect.fn("prepareOwnerFx")(function* ({ y }: { readonly y: number }) {
	const owner = yield* spawnItemFx({
		itemUid: U.forge,
		spaceUid: U.home,
		position: {
			x: 0,
			y,
		},
	});
	for (let index = 0; index < 3; index += 1)
		yield* spawnItemFx({
			itemUid: U.water,
			spaceUid: U.home,
			position: {
				x: index + 1,
				y,
			},
		});
	yield* spawnItemFx({
		itemUid: U.tool,
		spaceUid: U.home,
		position: {
			x: 4,
			y,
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
			startPaused: true,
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
						y: 0,
					}),
				),
			);
			const second = await Effect.runPromise(
				session.runFx(
					prepareOwnerFx({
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
					.sort((a, b) => a - b),
			).toEqual(
				[
					first.id,
					second.id,
				].sort((a, b) => a - b),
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
