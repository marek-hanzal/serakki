import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";

it("advances an empty world by exact fixed steps and wraps a 64-minute cycle", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const authored = createTickFailureTestConfig();
				authored.start.time = 0;
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				for (const expected of [
					720,
					0,
				]) {
					let remaining = 19_199;
					while (remaining > 0) {
						const steps = Math.min(6000, remaining);
						const advanced = engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps,
							},
						});
						expect(advanced.outcome.kind).toBe("ok");
						expect(advanced.events).toEqual([]);
						remaining -= steps;
					}
					expect(engine.readCheckpointFn().state.time).toBe((expected || 1440) - 0.0375);
					const finalStep = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(finalStep.outcome.kind).toBe("ok");
					expect(finalStep.events).toEqual([]);
					expect(engine.readCheckpointFn().state.time).toBe(expected);
				}
				expect(initial.state.time).toBe(0);
				expect(engine.readCheckpointFn().state.items).toEqual([]);
			}),
		),
	);
});
