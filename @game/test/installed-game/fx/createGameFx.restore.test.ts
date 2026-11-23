import { Cause, Effect, Exit, Option } from "effect";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameSaveSlotError } from "~/installed-game/error/GameSaveSlotError";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import {
	createActiveGameFx,
	createStorages,
	encodeJsonFn,
	installWorkerTransportFn,
	spawnWaterFn,
} from "./createGameFx.test/fixture";

describe("createGameFx restore", () => {
	installWorkerTransportFn();

	it("pins validated restore bytes and rejects missing, invalid or inadmissible snapshots", async () => {
		const storages = await createStorages();
		const game = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		try {
			await game.requestFn({
				op: "save.flush",
				payload: {},
			});
			const bytes = storages.readSaved();
			if (bytes === null) throw new Error("Expected saved bytes");
			const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
			const apply = await Effect.runPromise(game.prepareRestoreFx("manual"));
			storages.setSaved(
				encodeJsonFn({
					invalid: true,
				}),
			);
			await Effect.runPromise(apply);
			expect(storages.readSaved()).toEqual(bytes);
			const missingItemBytes = encodeJsonFn({
				...saved,
				checkpoint: {
					...saved.checkpoint,
					state: {
						...saved.checkpoint.state,
						items: saved.checkpoint.state.items.map((item) => ({
							...item,
							itemUid: 999991,
						})),
					},
				},
			});
			for (const rejected of [
				null,
				encodeJsonFn({
					invalid: true,
				}),
				missingItemBytes,
			]) {
				storages.setSaved(rejected);
				if (rejected === missingItemBytes) {
					expect(
						await Effect.runPromise(Effect.flip(game.prepareRestoreFx("manual"))),
					).toMatchObject({
						code: "admission-rejected",
					});
				} else {
					const failure = await Effect.runPromise(
						Effect.flip(game.prepareRestoreFx("manual")),
					);
					// Restore never raises the clear-authorizing bootstrap failure.
					expect(failure).toBeInstanceOf(GameSaveSlotError);
					expect(failure).toMatchObject({
						_tag: "GameSaveSlotError",
						saveKey: storages.saveKey,
						slot: "manual",
					});
				}
				expect(storages.readSaved()).toEqual(rejected);
				expect(game.getFatalErrorFn()).toBeNull();
			}
		} finally {
			await Effect.runPromise(game.disposeWithoutSaveFx);
		}
	});

	it("restores an older compatible minor save and stamps the current directory version", async () => {
		const storages = await createStorages("1.1");
		const first = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await Effect.runPromise(first.disposeFx);
		const bytes = storages.readSaved();
		if (bytes === null) throw new Error("Expected a save.");
		const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
		storages.setSaved(
			encodeJsonFn({
				...saved,
				version: "1.0",
			}),
		);

		const restored = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await Effect.runPromise(restored.disposeFx);
		const upgradedBytes = storages.readSaved();
		if (upgradedBytes === null) throw new Error("Expected an upgraded save.");
		expect((await Effect.runPromise(decodeSerakkiSaveFx(upgradedBytes))).version).toBe("1.1");
	});

	it("rejects a different gameplay major without changing its save", async () => {
		const storages = await createStorages();
		const first = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await spawnWaterFn(first);
		await Effect.runPromise(first.disposeFx);
		const bytes = storages.readSaved();
		if (bytes === null) throw new Error("Expected a save.");
		const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
		const incompatibleBytes = encodeJsonFn({
			...saved,
			version: "2.0",
		});
		storages.setSaved(incompatibleBytes);

		await expect(
			Effect.runPromise(
				createActiveGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
				}),
			),
		).rejects.toBeInstanceOf(GameSaveBootstrapError);
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(incompatibleBytes);
	});

	it("rejects an invalid save before constructing or starting a partial game session", async () => {
		const storages = await createStorages();
		storages.setSaved(
			encodeJsonFn({
				version: "not-a-version",
				serakki: SerakkiAppVersion,
				checkpoint: {},
			}),
		);
		const createObjectUrl = vi.spyOn(URL, "createObjectURL");

		const exit = await Effect.runPromiseExit(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isSuccess(exit)) throw new Error("Expected invalid save failure.");
		const failure = Cause.findErrorOption(exit.cause);
		expect(Option.isSome(failure)).toBe(true);
		if (Option.isNone(failure)) throw new Error("Expected typed save failure.");
		expect(failure.value).toBeInstanceOf(GameSaveBootstrapError);
		if (!(failure.value instanceof GameSaveBootstrapError))
			throw new Error("Expected GameSaveBootstrapError.");
		expect(failure.value.saveKey).toEqual(storages.saveKey);
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);

		expect(createObjectUrl).not.toHaveBeenCalled();
		expect(storages.readSaved()).not.toBeNull();
	});
});
