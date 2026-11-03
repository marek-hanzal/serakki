import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { boardLocation, multiSpaceTestConfig } from "~test/space/support/multiSpaceTestConfig";

describe("multi-space simulation", () => {
	it("completes active jobs outside the presented space", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				const worker = yield* spawnItemFx({
					id: "runtime:worker",
					itemUid: "worker",
					location: boardLocation(
						readSpaceInstanceIdFn({
							spaceUid: "room-2",
						}),
						0,
					),
				});
				yield* startLineFx({
					ownerItemId: worker.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:worker:run",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2 * BackgroundSimulationWindowMs,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: multiSpaceTestConfig,
				}),
			),
		);

		expect(runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(runtime.jobs).toEqual([]);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === "log" &&
					item.location.scope === "board" &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "room-2",
						}),
			),
		).toBe(true);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === "log" &&
					item.location.scope === "board" &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
			),
		).toBe(false);
	});

	it("ages timers and applies explicit ending output outside the presented space", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "runtime:temporary",
					itemUid: "temporary",
					location: boardLocation(
						readSpaceInstanceIdFn({
							spaceUid: "room-3",
						}),
						1,
					),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 6 * BackgroundSimulationWindowMs,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: multiSpaceTestConfig,
				}),
			),
		);

		expect(runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(runtime.items.some((item) => item.id === "runtime:temporary")).toBe(false);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === "log" &&
					item.location.scope === "board" &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "room-3",
						}),
			),
		).toBe(true);
	});
});
