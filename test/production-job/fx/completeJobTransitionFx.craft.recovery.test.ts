import { Effect, Random } from "effect";

import { expect, it } from "vitest";

import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";

import type { JobSchema } from "~/production-job/schema/JobSchema";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { spawnItemFx } from "~test/support/spawnItemFx";

import { completeJobRuntimeForTestFx } from "~test/production-job/support/completeJobRuntimeForTestFx";

import { startLineFx } from "~test/production-job/support/startLineTestFx";

import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";

import {
	projectRandomCraftOutputFx,
	runCraft,
	spawnCraftFx,
} from "~test/production-job/fx/completeJobTransitionFx.craft.test/fixture";

it("keeps blocked craft completion unchanged and replays one deterministic outcome", () => {
	const result = runCraft(
		Effect.gen(function* () {
			const owner = yield* spawnCraftFx({
				itemUid: "craft:random",
			});
			let blockerIndex = 0;
			for (let y = 0; y < 2; y += 1) {
				for (let x = 0; x < 3; x += 1) {
					if (x === 0 && y === 0) continue;
					yield* spawnItemFx({
						id: `runtime:blocker:${blockerIndex}`,
						itemUid: "item:blocker",
						location: {
							scope: "board",
							space: 0,
							position: {
								x,
								y,
							},
						},
					});
					blockerIndex += 1;
				}
			}
			yield* startLineFx({
				ownerItemId: owner.id,
				lineUid: "line:craft:random",
			});
			const running = yield* readRuntimeFx();
			const liveJob = running.jobs[0];
			if (liveJob === undefined) throw new Error("Expected craft completion job.");
			const job = {
				...liveJob,
				id: "job:craft:deterministic",
				remainingMs: 0,
			} satisfies JobSchema.Type;
			const fullRuntime = {
				...running,
				jobs: [
					job,
				],
			} satisfies RuntimeSchema.Type;
			const freeRuntime = {
				...fullRuntime,
				items: fullRuntime.items.filter(
					(item) => item.id !== "runtime:blocker:0" && item.id !== "runtime:blocker:1",
				),
			} satisfies RuntimeSchema.Type;
			const blocked = yield* attemptJobCompletionFx({
				jobId: job.id,
				runtime: fullRuntime,
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.01,
					]),
				),
			);
			const immediate = yield* completeJobRuntimeForTestFx({
				jobId: job.id,
				runtime: freeRuntime,
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.01,
					]),
				),
			);
			const retried = yield* completeJobRuntimeForTestFx({
				jobId: job.id,
				runtime: freeRuntime,
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.99,
					]),
				),
			);

			return {
				blocked,
				fullRuntime,
				immediate: yield* projectRandomCraftOutputFx({
					runtime: immediate,
				}),
				retried: yield* projectRandomCraftOutputFx({
					runtime: retried,
				}),
			};
		}),
	);

	expect(result.blocked).toMatchObject({
		type: "blocked",
	});
	if (result.blocked.type === "blocked") {
		expect(result.blocked.runtime).toBe(result.fullRuntime);
		expect(result.blocked.runtime.items.some((item) => item.item.uid === "craft:random")).toBe(
			true,
		);
		expect(result.blocked.runtime.jobs).toHaveLength(1);
	}
	expect(result.immediate).not.toEqual([]);
	expect(result.retried).toEqual(result.immediate);
});
