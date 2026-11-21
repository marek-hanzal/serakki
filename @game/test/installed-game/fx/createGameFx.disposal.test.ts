import { Effect } from "effect";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryTestUids as U } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	createActiveGameFx,
	createStorages,
	installWorkerTransportFn,
	spawnWaterFn,
} from "./createGameFx.test/fixture";

describe("createGameFx disposal", () => {
	installWorkerTransportFn();

	it("retries failed public game disposal without releasing its retry resources", async () => {
		const storages = await createStorages();
		const diagnosticWrites: Array<DiagnosticRecordSchema.Type> = [];
		vi.stubGlobal("window", {
			serakki: {
				diagnostics: {
					writeFn: (record: DiagnosticRecordSchema.Type) => {
						diagnosticWrites.push(record);
						return Promise.resolve();
					},
				},
			},
		});
		const failure = new Error("disk full");
		let writes = 0;
		const saveStorage: GameSaveStorage = {
			...storages.saveStorage,
			writeFx: (key, bytes) =>
				Effect.suspend(() => {
					writes += 1;
					if (writes === 1) return Effect.fail(failure);
					return storages.saveStorage.writeFx(key, bytes);
				}),
		};
		const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL");
		const game = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage,
			}),
		);
		const resourceUrl = game.getResourceUrlFn(U.waterArtwork);
		const spawned = await spawnWaterFn(game);

		await expect(Effect.runPromise(game.disposeFx)).rejects.toMatchObject({
			cause: {
				code: "save-failed",
			},
		});
		expect(writes).toBe(1);
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		expect(diagnosticWrites.some(({ event }) => event === "session-ended")).toBe(false);
		expect(game.getResourceUrlFn(U.waterArtwork)).toBe(resourceUrl);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		await expect(
			game.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
				},
			}),
		).rejects.toMatchObject({
			code: "closing",
		});

		await expect(Effect.runPromise(game.disposeFx)).resolves.toBeUndefined();
		expect(writes).toBe(2);
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
		expect(diagnosticWrites.filter(({ event }) => event === "session-ended")).toEqual([
			expect.objectContaining({
				data: expect.objectContaining({
					reason: "saved",
				}),
			}),
		]);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow(
			`Game resource ${U.waterArtwork} is unavailable.`,
		);
		const saved = storages.readSaved();
		expect(saved).not.toBeNull();
		if (saved === null) throw new Error("Expected the retried save bytes.");
		const decoded = await Effect.runPromise(decodeSerakkiSaveFx(saved));
		expect(decoded.checkpoint.state.items.map(({ id }) => id)).toContain(spawned.itemId);
	});

	it("releases public game resources after explicit discard of a failed save", async () => {
		const storages = await createStorages();
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		vi.stubGlobal("window", {
			serakki: {
				diagnostics: {
					writeFn: () => {
						throw new Error("logger unavailable");
					},
				},
			},
		});
		const saveStorage: GameSaveStorage = {
			...storages.saveStorage,
			writeFx: () => Effect.fail(new Error("disk still full")),
		};
		const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL");
		const game = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage,
			}),
		);
		await expect(Effect.runPromise(game.disposeFx)).rejects.toMatchObject({
			cause: {
				code: "save-failed",
			},
		});
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		await expect(Effect.runPromise(game.disposeWithoutSaveFx)).resolves.toBeUndefined();
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow(
			`Game resource ${U.waterArtwork} is unavailable.`,
		);
	});
});
