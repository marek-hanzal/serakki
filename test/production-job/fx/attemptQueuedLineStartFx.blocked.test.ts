import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { attemptQueuedLineStartFx } from "~/production-job/fx/attemptQueuedLineStartFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { useGameFx } from "~test/support/useGameFx";
import {
	createBlockedQueueFixture,
	type Blocker,
} from "./attemptQueuedLineStartFx.blocked.test/fixture";

describe("queued blocked probes", () => {
	it.each<Blocker>([
		"missing-input",
		"rule",
		"self-unit",
		"aggregate-self-unit",
		"target-unit",
	])(
		"preserves input, units, reservations, deliveries and randomness on %s rejection",
		(blocker) => {
			const { config, runtime, request } = createBlockedQueueFixture(blocker);
			const snapshot = structuredClone(runtime);
			const expectedRandom = Effect.runSync(
				Random.next.pipe(Random.withSeed("queue-probes")),
			);
			const result = Effect.runSync(
				Effect.gen(function* () {
					const first = yield* attemptQueuedLineStartFx({
						requestId: request.id,
						runtime,
					});
					const retry = yield* attemptQueuedLineStartFx({
						requestId: request.id,
						runtime: first.runtime,
					});
					const random = yield* Random.next;
					const later = yield* attemptQueuedLineStartFx({
						requestId: "request:ready",
						runtime: retry.runtime,
					});
					return {
						first,
						retry,
						random,
						later,
					};
				}).pipe(
					Random.withSeed("queue-probes"),
					useGameFx({
						config,
					}),
				),
			);

			for (const attempt of [
				result.first,
				result.retry,
			]) {
				expect(attempt).toMatchObject({
					type: "blocked",
					error: {
						_tag: "LineRunUnavailableError",
					},
				});
				expect(attempt.runtime).toBe(runtime);
				expect(attempt).not.toHaveProperty("facts");
			}
			expect(runtime).toEqual(snapshot);
			expect(result.random).toBe(expectedRandom);
			expect(result.later.type).toBe("started");
			expect(result.later.runtime.jobQueue).toEqual([
				request,
			]);
			expect(result.later.runtime.items.find((item) => item.id === "buffer")).toEqual(
				snapshot.items.find((item) => item.id === "buffer"),
			);
		},
	);

	it("does not let mixed missing and buffered input costs claim Autofill priority beyond the shared unit budget", () => {
		const { config, runtime, request } = createBlockedQueueFixture("aggregate-self-unit");
		const result = Effect.runSync(
			advanceRuntimeStepFx(runtime).pipe(
				useGameFx({
					config,
				}),
			),
		);
		const events = projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: result.runtime,
			facts: result.facts,
		});
		expect(result.runtime.jobs).toMatchObject([
			{
				ownerItemId: request.ownerItemId,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "ready",
				}),
			},
		]);
		expect(result.runtime.jobQueue).toEqual([
			request,
		]);
		expect(result.runtime.items).toEqual(runtime.items);
		expect(events).toMatchObject([
			{
				type: "job:started",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "ready",
				}),
			},
		]);
	});
});
