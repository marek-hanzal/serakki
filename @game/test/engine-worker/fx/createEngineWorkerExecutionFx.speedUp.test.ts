import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createSessionFixtureFx } from "~test/engine-worker/support/createSessionFixtureFx";

describe("C++ execution speed", () => {
	it.effect("keeps the speed multiplier out of the commit sequence and the saved World", () =>
		Effect.gen(function* () {
			const { execution, inspectFx } = yield* createSessionFixtureFx();
			const before = yield* inspectFx;
			yield* execution.setSpeedFx(25);
			expect(yield* inspectFx).toEqual(before);
			expect(execution.readSnapshotFn().sequence).toBe(before.sequence);
		}),
	);
});
