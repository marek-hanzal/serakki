import { expect, it } from "@effect/vitest";
import { Cause, Clock, Effect, Exit } from "effect";
import { TestClock } from "effect/testing";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";

for (const composite of [
	false,
	true,
]) {
	it.effect(
		`preserves ${composite ? "mixed failure and defect" : "defect"} after grant expiry without replaying the read`,
		() =>
			Effect.gen(function* () {
				const clock = yield* Clock.Clock;
				const defect = new Error("Read consumer defect");
				const cause = composite
					? Cause.combine(Cause.fail("Read rejected"), Cause.die(defect))
					: Cause.die(defect);
				let requests = 0;
				let attempts = 0;
				const access = yield* createSignedAccessFx({
					keyFn: (key: string) => key,
					acquireFx: (keys) =>
						Effect.gen(function* () {
							requests += 1;
							const now = yield* clock.currentTimeMillis;
							return keys.map(() => ({
								expiresAt: Math.floor(now / 1000) + 3600,
							}));
						}),
				});
				const exit = yield* Effect.exit(
					access.useFx(
						"a",
						() =>
							Effect.gen(function* () {
								attempts += 1;
								if (attempts > 1) return "Unexpected replay";
								yield* TestClock.adjust(3_600_001);
								return yield* Effect.failCause(cause);
							}),
						{
							retryRead: true,
						},
					),
				);
				expect(exit._tag).toBe("Failure");
				if (Exit.isFailure(exit)) expect(exit.cause).toBe(cause);
				expect(attempts).toBe(1);
				expect(requests).toBe(1);
			}),
	);
}
