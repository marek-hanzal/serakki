import { startFx } from "~/game-start/fx/startFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";

const config = createJobTestConfig();

describe("persisted cheat state", () => {
	it("survives save/load and preserves options while Cheat mode is disabled", async () => {
		let cheatsEnabled = false;

		let saved: StateSchema.Type | undefined;
		const session = await createTestGameSession({
			cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
			config: prepareGameConfigFn(config),
			tickIntervalMs: 60_000,
			save: {
				intervalMs: 0,
				writeFx: (state) =>
					Effect.sync(() => {
						saved = state;
					}),
			},
		});
		await session.runFn(startFx());

		try {
			await session.runFn(
				setSpeedUpGameplayFx({
					enabled: true,
				}),
			);
			await session.runFn(
				Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx())),
			);
			await session.runFn(setGameTimeFx(1079.9625));
			await Effect.runPromise(session.flushSaveFx);
		} finally {
			await Effect.runPromise(session.disposeFx);
		}

		if (saved === undefined) throw new Error("Expected persisted cheat state.");
		expect(saved.cheats).toEqual({
			everEnabled: true,
			speedUpGameplay: true,
		});
		expect(saved.time).toBe(1079.9625);
		cheatsEnabled = false;
		const restored = await createTestGameSession({
			cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
			config: prepareGameConfigFn(config),
			state: saved,
			tickIntervalMs: 60_000,
		});
		try {
			expect(restored.getSnapshotFn().cheats).toEqual(saved.cheats);
			await restored.runFn(
				Effect.sync(() => {
					cheatsEnabled = false;
				}).pipe(Effect.andThen(markCheatsEnabledFx())),
			);
			expect(restored.getSnapshotFn().cheats).toEqual({
				everEnabled: true,
				speedUpGameplay: true,
			});
			await expect(restored.runFn(setGameTimeFx(0))).rejects.toMatchObject({
				_tag: "CheatModeDisabledError",
			});
			expect(restored.getSnapshotFn().time).toBe(saved.time);
		} finally {
			await Effect.runPromise(restored.disposeFx);
		}
	});
});
