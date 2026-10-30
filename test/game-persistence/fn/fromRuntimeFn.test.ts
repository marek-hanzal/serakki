import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { setSimpleModeFx } from "~/game-runtime/fx/setSimpleModeFx";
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
		await first.runFn(startFx());
		await first.runFn(setSimpleModeFx(false));
		expect(await first.runFn(acknowledgeGameEntryFx())).toBe(true);
		const acknowledged = first.getSnapshotFn();
		expect(await first.runFn(acknowledgeGameEntryFx())).toBe(false);
		expect(first.getSnapshotFn()).toBe(acknowledged);
		const state = fromRuntimeFn({
			runtime: first.getSnapshotFn(),
		});
		expect(state.simpleMode).toBe(false);
		expect(state.entrySeen).toBe(true);
		await first.runFn(setSimpleModeFx(true));
		expect(state.items[0]).not.toHaveProperty("remainingUnits");
		expect(state.items[0]).not.toHaveProperty("remainingDurationMs");
		await first.runFn(
			spawnItemFx({
				id: "runtime:later",
				itemUid: "water",
				location: {
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "initial",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			}),
		);
		expect(state.items.some(({ id }) => id === "runtime:later")).toBe(false);

		const restored = await createTestGameSession({
			config: prepareGameConfigFn(testGameDirectoryConfig),
			state,
			tickIntervalMs: 60_000,
		});
		try {
			expect(restored.getSnapshotFn().entrySeen).toBe(true);
			expect(await restored.runFn(acknowledgeGameEntryFx())).toBe(false);
			expect(restored.getSnapshotFn().simpleMode).toBe(false);
			expect(
				fromRuntimeFn({
					runtime: restored.getSnapshotFn(),
				}).simpleMode,
			).toBe(false);
			expect(first.getSnapshotFn().simpleMode).toBe(true);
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
