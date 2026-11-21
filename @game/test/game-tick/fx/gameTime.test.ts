import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it.effect("advances an empty world by exact fixed steps and wraps a 64-minute cycle", () =>
	Effect.gen(function* () {
		const authored = createJobTestConfig();
		authored.start.time = 0;
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(authored),
		});
		const initial = engine.readCheckpointFn();
		for (const expected of [
			720,
			0,
		]) {
			let remaining = 19_199;
			while (remaining > 0) {
				const steps = Math.min(6000, remaining);
				const advanced = engine.advanceFn(steps);
				expect(advanced.outcome.kind).toBe("ok");
				expect(advanced.events).toEqual([]);
				remaining -= steps;
			}
			expect(engine.readCheckpointFn().state.time).toBe((expected || 1440) - 0.0375);
			const finalStep = engine.advanceFn();
			expect(finalStep.outcome.kind).toBe("ok");
			expect(finalStep.events).toEqual([]);
			expect(engine.readCheckpointFn().state.time).toBe(expected);
		}
		expect(initial.state.time).toBe(0);
		expect(engine.readCheckpointFn().state.items).toEqual([]);
	}),
);
