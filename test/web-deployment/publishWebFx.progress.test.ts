import { it } from "@effect/vitest";
import { Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, expect } from "vitest";
import { createFixtureFn } from "./publishWebFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.effect.each([
	201,
	403,
	"interrupt",
] as const)(
	"reports a stalled upload honestly and stops its feedback on settlement (%s)",
	(outcome) =>
		Effect.scoped(
			Effect.gen(function* () {
				const current = yield* Effect.tryPromise(() => createFixtureFn());
				fixture = current;
				current.prepopulateFn();
				current.remote.delete("/serakki-dev-site/assets/main.js");
				let releaseFn: () => void = () => {};
				const gate = new Promise<void>((resolveFn) => {
					releaseFn = resolveFn;
				});
				let arriveFn: () => void = () => {};
				const arrived = new Promise<void>((resolveFn) => {
					arriveFn = resolveFn;
				});
				current.setPutHookFn(async () => {
					arriveFn();
					await gate;
					return outcome === 403 ? 403 : 201;
				});
				yield* Effect.gen(function* () {
					const run = yield* current.runFx().pipe(
						Effect.forkScoped({
							startImmediately: true,
						}),
					);
					yield* Effect.promise(() => arrived);
					// The server received the body, but has not acknowledged it; progress must distinguish both.
					expect(current.logs[0]).toContain("checking prepared files");
					expect(
						current.logs.some((message) => message.includes("Hashing community: done")),
					).toBe(true);
					expect(
						current.logs.some((message) =>
							message.includes("Comparing Bunny community: done"),
						),
					).toBe(true);
					const beforePulse = current.logs.length;
					yield* TestClock.adjust(1_999);
					expect(current.logs).toHaveLength(beforePulse);
					yield* TestClock.adjust(1);
					expect(current.logs).toHaveLength(beforePulse + 1);
					expect(current.logs.at(-1)).toMatch(
						/Uploading site assets: working; 0\/1 files confirmed; [1-9][0-9]* bytes\/[1-9][0-9]* bytes streamed \(including retry traffic\) \(2s\)/,
					);
					if (outcome === "interrupt") yield* Fiber.interrupt(run);
					else releaseFn();
					const exit = yield* Fiber.await(run);
					expect(Exit.isSuccess(exit)).toBe(outcome === 201);
					expect(
						current.logs.some((message) => message.startsWith("Published dev:")),
					).toBe(outcome === 201);
					if (outcome !== 201) {
						expect(
							current.events.some(({ path }) => path === "/api/publication/activate"),
						).toBe(false);
						expect(current.logs.at(-1)).toContain("stopped");
					}
					const afterSettlement = [
						...current.logs,
					];
					yield* TestClock.adjust(20_000);
					expect(current.logs).toEqual(afterSettlement);
					expect(current.logs.join("\n")).not.toContain("account-secret");
					expect(current.logs.join("\n")).not.toContain("zone-secret");
				}).pipe(Effect.ensuring(Effect.sync(releaseFn)));
			}),
		),
);
