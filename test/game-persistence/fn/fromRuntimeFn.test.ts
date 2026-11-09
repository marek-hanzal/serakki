import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { startFx } from "~/game-start/fx/startFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

it("creates a detached complete state that constructs one fresh session", async () => {
	const first = await createTestGameSession({
		config: prepareGameConfigFn(testGameDirectoryConfig),
		tickIntervalMs: 60_000,
	});
	try {
		expect(first.getSnapshotFn().entrySeen).toBe(false);
		await Effect.runPromise(first.runFx(startFx()));
		expect(await Effect.runPromise(first.runFx(acknowledgeGameEntryFx()))).toBe(true);
		const acknowledged = first.getSnapshotFn();
		expect(await Effect.runPromise(first.runFx(acknowledgeGameEntryFx()))).toBe(false);
		expect(first.getSnapshotFn()).toBe(acknowledged);
		const state = fromRuntimeFn({
			runtime: first.getSnapshotFn(),
		});
		expect(state.entrySeen).toBe(true);
		await Effect.runPromise(
			first.runFx(
				spawnItemFx({
					id: "runtime:later",
					itemUid: "water",
					location: {
						space: readSpaceInstanceIdFn({
							spaceUid: "initial",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			),
		);
		expect(state.items.some(({ id }) => id === "runtime:later")).toBe(false);

		const restored = await createTestGameSession({
			config: prepareGameConfigFn(testGameDirectoryConfig),
			state,
			tickIntervalMs: 60_000,
		});
		try {
			expect(restored.getSnapshotFn().entrySeen).toBe(true);
			expect(await Effect.runPromise(restored.runFx(acknowledgeGameEntryFx()))).toBe(false);
			expect(restored.getSnapshotFn().items.map(({ id }) => id)).toEqual(
				first
					.getSnapshotFn()
					.items.filter(({ id }) => id !== "runtime:later")
					.map(({ id }) => id),
			);
		} finally {
			await Effect.runPromise(restored.disposeWithoutSaveFx);
		}
	} finally {
		await Effect.runPromise(first.disposeWithoutSaveFx);
	}
});
