import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createEnginePerformanceFx } from "~/game-performance/fx/createEnginePerformanceFx";
import { EnginePerformanceWindowSchema } from "~/game-performance/schema/EnginePerformanceWindowSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it.effect("keeps TS advance totals and peak details scoped to each desktop poll", () =>
	Effect.gen(function* () {
		const store = yield* RuntimeStoreFx;
		const initial = store.readUnsafeFn();
		const identities = yield* RuntimeIdAllocatorFx;
		// These allocated handles label a synthetic observation; no gameplay completion is executed.
		const space = yield* identities.issue;
		const jobId = yield* identities.issue;
		const ownerItemId = yield* identities.issue;
		const next: CommittedTransitionSchema.Type = {
			...initial,
			sequence: 1,
			previousRuntime: initial.runtime,
			simulationElapsedMs: SimulationStepMs * 2,
			events: [
				{
					type: "job:completed",
					space,
					jobId,
					ownerItemId,
					itemUid: U.forge,
					productionUid: U.line,
				},
			],
		};
		const { port1, port2 } = new MessageChannel();
		yield* Effect.addFinalizer(() => Effect.sync(() => port2.close()));
		const performance = yield* createEnginePerformanceFx(
			{
				postMessageFn: (value) => port1.postMessage(value),
				closeFn: () => port1.close(),
				subscribeFn: (onMessageFn) => {
					const receiveFn = (event: MessageEvent<unknown>) => onMessageFn(event.data);
					port1.addEventListener("message", receiveFn);
					port1.start();
					return () => port1.removeEventListener("message", receiveFn);
				},
			},
			"session",
		);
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
		performance.recordTsFn(next, 120);
		const first = EnginePerformanceWindowSchema.parse(yield* pollFx);
		expect(first).toMatchObject({
			engine: "typescript",
			timing: {
				advances: 1,
				simulationSteps: 2,
				totalMs: 120,
				over100Ms: 1,
			},
			peak: {
				sequence: 1,
				jobsCompleted: 1,
			},
		});
		performance.recordTsFn(
			{
				...next,
				sequence: 2,
			},
			30,
		);
		const second = EnginePerformanceWindowSchema.parse(yield* pollFx);
		expect(second).toMatchObject({
			timing: {
				advances: 1,
				totalMs: 30,
			},
			peak: {
				sequence: 2,
			},
		});
		expect(yield* pollFx).toBeNull();
	}).pipe(
		Effect.provide(
			GameRuntimeLayerFx({
				config: prepareGameConfigFn(createJobTestConfig()),
			}),
		),
	),
);
