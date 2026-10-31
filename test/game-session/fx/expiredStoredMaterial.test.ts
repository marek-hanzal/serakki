import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { useGameFx } from "~test/support/useGameFx";
import {
	config,
	state,
	expireStoredMaterialFx,
	replaceBlockerWithFreshMaterialFx,
} from "~test/production-input/fx/expiredStoredMaterial.test/fixture";

it("keeps a loaded session alive while a queued input's terminal output is blocked", async () => {
	const ready = Effect.runSync(
		Effect.gen(function* () {
			yield* expireStoredMaterialFx;
			yield* replaceBlockerWithFreshMaterialFx;
			yield* enqueueLineFx({
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "work",
				}),
			});
			return fromRuntimeFn({
				runtime: yield* readRuntimeFx(),
			});
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		state: ready,
		tickIntervalMs: 5,
	});
	try {
		await expect
			.poll(
				() =>
					session.getFatalErrorFn() !== null ||
					(session.getSnapshotFn().items.find((item) => item.id === "fresh")?.schedule
						?.remainingDurationMs ?? 10_000) < 10_000,
			)
			.toBe(true);
		expect(session.getFatalErrorFn()).toBeNull();
		expect(session.getSnapshotFn().jobQueue).toEqual(ready.jobQueue);
		expect(
			session.getSnapshotFn().items.find((item) => item.id === "stale")?.location.scope,
		).toBe("input");
		expect(
			session.getSnapshotFn().items.find((item) => item.id === "fresh")?.location.scope,
		).toBe("board");
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
