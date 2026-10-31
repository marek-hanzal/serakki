import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { expect, it } from "vitest";

import { attemptJobCompletionFx } from "~/line-execution/fx/attemptJobCompletionFx";

import type { JobSchema } from "~/line-execution/schema/JobSchema";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { spawnItemFx } from "~test/support/spawnItemFx";

import { startLineFx } from "~test/line-execution/support/startLineTestFx";

import {
	runCraft,
	spawnCraftFx,
} from "~test/line-execution/fx/completeJobTransitionFx.craft.test/fixture";

it("keeps a self-depleted owner and its job when completion output cannot fit", () => {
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
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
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
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:craft:random",
				}),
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
			const blocked = yield* attemptJobCompletionFx({
				jobId: job.id,
				runtime: fullRuntime,
			});
			return {
				blocked,
				fullRuntime,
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
});
