import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { createSessionOpenFn } from "./createGameSession.test/fixture";

describe("C++ execution bootstrap lifecycle", () => {
	beforeEach(() =>
		vi.useFakeTimers({
			toFake: [
				"setTimeout",
				"clearTimeout",
			],
		}),
	);
	afterEach(() => vi.useRealTimers());
	it("releases its real C++ owner exactly once after post-constructor bootstrap failure", async () => {
		const binding = await Effect.runPromise(loadTestEngineBindingFx());
		let created = 0,
			freed = 0;
		const failure = new Error("bootstrap query failed");
		// Only the host query failure is injected; construction, start and release
		// still execute the real addon. No arbitrary gameplay callback exists.
		const observed: EngineBinding = {
			...binding,
			createFn: (input) => {
				const engine = binding.createFn(input);
				created++;
				return {
					command: (input) => engine.command(input),
					control: (input) => engine.control(input),
					snapshot: () => engine.snapshot(),
					diagnostics: () => engine.diagnostics(),
					inspectWorld: () => engine.inspectWorld(),
					query: () => {
						throw failure;
					},
					free: () => {
						freed++;
						engine.free();
					},
				};
			},
		};
		const exit = await Effect.runPromiseExit(
			Effect.scoped(
				createEngineWorkerExecutionFx(Effect.succeed(observed))({
					sessionId: "bootstrap-failure",
					open: createSessionOpenFn(),
					isSavingEnabledFn: () => true,
					writeSaveFx: () => Effect.die("Bootstrap must not publish a save."),
				}),
			),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			const error = Cause.findErrorOption(exit.cause);
			expect(Option.isSome(error)).toBe(true);
			if (Option.isSome(error))
				expect(error.value).toMatchObject({
					cause: failure,
				});
		}
		expect(created).toBe(1);
		expect(freed).toBe(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(freed).toBe(1);
		expect(vi.getTimerCount()).toBe(0);
	});
	it("interrupts image acquisition before an instance or Tick/save producer can escape", async () => {
		const binding = await Effect.runPromise(loadTestEngineBindingFx());
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const entered = yield* Deferred.make<void>();
					let constructed = 0,
						interrupted = 0;
					const observed: EngineBinding = {
						...binding,
						createFn: (input) => {
							constructed++;
							return binding.createFn(input);
						},
					};
					const acquisition = Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Effect.never),
						Effect.as(observed),
						Effect.onInterrupt(() =>
							Effect.sync(() => {
								interrupted++;
							}),
						),
					);
					const creating = yield* createEngineWorkerExecutionFx(acquisition)({
						sessionId: "bootstrap-interrupted",
						open: createSessionOpenFn(),
						isSavingEnabledFn: () => true,
						writeSaveFx: () =>
							Effect.die("Interrupted bootstrap must not publish a save."),
					}).pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(entered);
					yield* Fiber.interrupt(creating);
					const exit = yield* Fiber.await(creating);
					expect(Exit.isFailure(exit)).toBe(true);
					if (Exit.isFailure(exit))
						expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
					expect(constructed).toBe(0);
					expect(interrupted).toBe(1);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1000));
					expect(constructed).toBe(0);
					expect(vi.getTimerCount()).toBe(0);
				}),
			),
		);
	});
});
