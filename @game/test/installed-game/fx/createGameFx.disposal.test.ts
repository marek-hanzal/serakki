import { Effect } from "effect";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryTestUids as U } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	createActiveGameFx,
	createStorages,
	installWorkerTransportFn,
} from "./createGameFx.test/fixture";

describe("createGameFx disposal", () => {
	installWorkerTransportFn();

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
