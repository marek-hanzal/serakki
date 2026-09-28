import { Effect } from "effect";
import { expect, it } from "vitest";

import { readBoardLineStatusTextFx } from "~/editor-board/fx/readBoardLineStatusTextFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import {
	blockedCompletionOwnerId,
	createBlockedCompletionTestConfig,
	prepareBlockedCompletionRuntimeFx,
} from "~test/game-tick/support/blockedCompletionTestRuntime";
import { useGameFx } from "~test/support/useGameFx";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

it("keeps line_status readable for a passive Board item without a queue", () => {
	const status = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const runtime = yield* readRuntimeFx();
			const owner = runtime.items.find((item) => item.item.uid === "water");
			if (owner === undefined) throw new Error("Passive Board item is missing.");
			return yield* readBoardLineStatusTextFx({
				ownerItemId: owner.id,
				runtime,
			});
		}).pipe(
			useGameFx({
				config: editorTestConfig,
			}),
		),
	);

	expect(status).toContain("No manual production lines.");
});

it("reports captured work and committed inputs while a zero-time job still awaits settlement", () => {
	const status = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareBlockedCompletionRuntimeFx();
			yield* runTickRuntimeByFx({
				elapsedMs: 1_000,
			});
			const runtime = yield* readRuntimeFx();
			const job = runtime.jobs.find(
				(entry) => entry.ownerItemId === blockedCompletionOwnerId,
			);
			if (job === undefined) throw new Error("Blocked job fixture did not retain its job.");
			return yield* readBoardLineStatusTextFx({
				ownerItemId: blockedCompletionOwnerId,
				runtime: {
					...runtime,
					jobs: runtime.jobs.map((entry) =>
						entry.id === job.id
							? {
									...entry,
									durationMs: 1_234,
								}
							: entry,
					),
				},
			});
		}).pipe(
			useGameFx({
				config: createBlockedCompletionTestConfig(),
			}),
		),
	);

	expect(status).toContain("Work duration: 1234 ms; work remaining: 0 ms");
	expect(status).toContain("job still active; settlement not confirmed");
	expect(status).toContain("Committed material roots: 4 (3 consumed, 1 reserved)");
	expect(status).toContain("Inputs for a new start (not the committed inputs of active jobs):");
	expect(status).not.toContain("completed");
});
