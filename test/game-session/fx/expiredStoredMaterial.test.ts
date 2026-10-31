import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { useGameFx } from "~test/support/useGameFx";
import {
	config,
	state,
	expireStoredMaterialFx,
	replaceBlockerWithFreshMaterialFx,
} from "~test/production-input/fx/expiredStoredMaterial.test/fixture";

it("starts a fired input after hydration without fail-stopping or collecting replacement material", async () => {
	const ready = Effect.runSync(
		Effect.gen(function* () {
			yield* expireStoredMaterialFx;
			yield* replaceBlockerWithFreshMaterialFx;
			yield* enqueueLineFx({
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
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
					session.getSnapshotFn().jobQueue.length === 0,
			)
			.toBe(true);
		expect(session.getFatalErrorFn()).toBeNull();
		expect(session.getSnapshotFn().jobQueue).toEqual([]);
		expect(
			session.getSnapshotFn().items.find((item) => item.id === "owner")?.remainingUnits,
		).toBe(4);
		expect(
			session.getSnapshotFn().items.find((item) => item.id === "stale")?.location.scope,
		).not.toBe("input");
		expect(
			session.getSnapshotFn().items.find((item) => item.id === "fresh")?.location.scope,
		).toBe("board");
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
