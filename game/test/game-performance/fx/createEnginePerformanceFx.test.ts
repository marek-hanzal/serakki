import { expect, it } from "@effect/vitest";
import { Effect, Scope, Exit } from "effect";
import { TestClock } from "effect/testing";
import { createEnginePerformanceFx } from "~/game-performance/fx/createEnginePerformanceFx";
import { EnginePerformanceWindowSchema } from "~/game-performance/schema/EnginePerformanceWindowSchema";

it.effect(
	"keeps C++ advance totals and peak DTOs scoped to each poll and closes the host channel",
	() =>
		Effect.gen(function* () {
			const { port1, port2 } = new MessageChannel();
			yield* Effect.addFinalizer(() => Effect.sync(() => port2.close()));
			const scope = yield* Scope.make();
			let closed = false;
			const performance = yield* createEnginePerformanceFx(
				{
					postMessageFn: (value) => port1.postMessage(value),
					closeFn: () => {
						closed = true;
						port1.close();
					},
					subscribeFn: (onMessageFn) => {
						const receiveFn = (event: MessageEvent<unknown>) => onMessageFn(event.data);
						port1.addEventListener("message", receiveFn);
						port1.start();
						return () => port1.removeEventListener("message", receiveFn);
					},
				},
				"session",
				"wasm",
			).pipe(Scope.provide(scope));
			const pollFx = Effect.promise(
				() =>
					new Promise<unknown>((resolveFn) => {
						port2.addEventListener(
							"message",
							(event: MessageEvent<unknown>) => resolveFn(event.data),
							{
								once: true,
							},
						);
						port2.start();
						port2.postMessage(null);
					}),
			);
			const sample = {
				sequence: 1,
				simulationSteps: 2,
				durationMs: 120,
				itemsBefore: 3,
				jobsBefore: 1,
				initializedSpacesBefore: 1,
				committedEvents: 2,
				eventsCounted: 2,
				itemMoves: 0,
				itemSwaps: 0,
				jobsStarted: 0,
				jobsCompleted: 1,
				jobsAborted: 0,
			};
			try {
				performance.recordFn(sample);
				performance.recordFn({
					...sample,
					sequence: 2,
					simulationSteps: 1,
					durationMs: 30,
				});
				yield* TestClock.adjust(1000);
				const first = EnginePerformanceWindowSchema.parse(yield* pollFx);
				expect(first).toMatchObject({
					engine: "wasm",
					windowMs: 1000,
					timing: {
						advances: 2,
						simulationSteps: 3,
						totalMs: 150,
						maxMs: 120,
						over100Ms: 1,
					},
					peak: {
						sequence: 1,
						durationMs: 120,
						jobsCompleted: 1,
					},
				});
				performance.recordFn({
					...sample,
					sequence: 3,
					durationMs: 30,
				});
				yield* TestClock.adjust(250);
				const second = EnginePerformanceWindowSchema.parse(yield* pollFx);
				expect(second).toMatchObject({
					windowMs: 250,
					timing: {
						advances: 1,
						totalMs: 30,
						maxMs: 30,
						over100Ms: 0,
					},
					peak: {
						sequence: 3,
						durationMs: 30,
					},
				});
				expect(yield* pollFx).toBeNull();
			} finally {
				yield* Scope.close(scope, Exit.void);
			}
			expect(closed).toBe(true);
			performance.recordFn(sample);
		}),
);
