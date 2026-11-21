import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";

describe("persisted cheat state", () => {
	it.effect("survives save/load and preserves options while Cheat mode is disabled", () =>
		Effect.gen(function* () {
			const config = createJobTestConfig(),
				fixture = yield* createDropFixtureFx(config);
			fixture.resultFn(
				fixture.commandFn({
					op: "session.preferences",
					payload: {
						cheats: false,
						simpleMode: false,
					},
				}),
			);
			fixture.resultFn(
				fixture.commandFn({
					op: "cheat.setSpeedUp",
					payload: {
						enabled: true,
					},
				}),
			);
			fixture.resultFn(
				fixture.commandFn({
					op: "session.preferences",
					payload: {
						cheats: true,
						simpleMode: false,
					},
				}),
			);
			fixture.resultFn(
				fixture.commandFn({
					op: "cheat.setWorldTime",
					payload: {
						timeOfDayMs: 64_797_750,
					},
				}),
			);
			const saved = fixture.readCheckpointFn();
			expect(saved.state.cheats).toEqual({
				everEnabled: true,
				speedUpGameplay: true,
			});
			expect(saved.state.timeOfDayMs).toBe(64_797_750);
			const restored = yield* createDropFixtureFx(config, saved);
			restored.resultFn(
				restored.commandFn({
					op: "session.preferences",
					payload: {
						cheats: false,
						simpleMode: false,
					},
				}),
			);
			expect(restored.readCheckpointFn().state.cheats).toEqual(saved.state.cheats);
			const before = restored.readCheckpointFn();
			expect(
				restored.commandFn({
					op: "cheat.setWorldTime",
					payload: {
						timeOfDayMs: 0,
					},
				}).outcome,
			).toMatchObject({
				kind: "error",
				error: {
					code: EngineErrorCode.CheatModeDisabledError,
				},
			});
			expect(restored.readCheckpointFn()).toEqual(before);
			expect(before.state.timeOfDayMs).toBe(saved.state.timeOfDayMs);
		}),
	);
});
