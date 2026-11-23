import { Effect } from "effect";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	createActiveGameFx,
	createStorages,
	createTestGameFx,
	installWorkerTransportFn,
} from "./createGameFx.test/fixture";

describe("createGameFx", () => {
	installWorkerTransportFn();

	it("leaves a healthy Current recoverable through ordinary load after Worker transport failure", async () => {
		const storages = await createStorages();
		const loadProps = {
			packageId: storages.packageId,
			directoryStorage: storages.directoryStorage,
			saveStorage: storages.saveStorage,
		};
		const first = await Effect.runPromise(createActiveGameFx(loadProps));
		await Effect.runPromise(first.disposeFx);
		const bytes = storages.readSaved();
		if (bytes === null) throw new Error("Expected Current save bytes.");
		const writeFx = vi.spyOn(storages.saveStorage, "writeFx");
		const Worker = globalThis.Worker;
		vi.stubGlobal(
			"Worker",
			class extends Worker {
				override postMessage(message: unknown) {
					const parsed = GameWorkerProtocolSchema.parse(message);
					if (parsed.kind === "request" && parsed.operation.op === "session.open") {
						expect(parsed.operation.payload.initial.kind).toBe("restore");
						queueMicrotask(() => this.dispatchEvent(new Event("error")));
						return;
					}
					super.postMessage(message);
				}
			},
		);

		await expect(Effect.runPromise(createTestGameFx(loadProps))).rejects.toMatchObject({
			code: "outcome-unknown",
		});
		vi.stubGlobal("Worker", Worker);
		const restored = await Effect.runPromise(createTestGameFx(loadProps));
		await Effect.runPromise(restored.disposeWithoutSaveFx);

		expect(writeFx).not.toHaveBeenCalled();
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(bytes);
	});

	it("identifies Current as the cause when its configured home is missing from State", async () => {
		const storages = await createStorages();
		const currentSpace = 1;
		const bytes = encodeSerakkiSaveFn({
			version: storages.descriptor.version,
			checkpoint: {
				sequence: 0,
				identityCursor: 1,
				random: [
					1,
					2,
					3,
					4,
				],
				state: {
					timeOfDayMs: testGameDirectoryConfig.start.timeOfDayMs,
					currentSpace,
					spaces: [
						{
							id: currentSpace,
							ownerId: 0,
							creatingDef: U.room7,
							activeDef: U.room7,
						},
					],
					items: [],
					jobs: [],
				},
			},
		});
		storages.setSaved(bytes);

		await expect(
			Effect.runPromise(
				createTestGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
				}),
			),
		).rejects.toMatchObject({
			_tag: "GameSaveBootstrapError",
			cause: {
				code: "saved-state-rejected",
			},
			saveKey: storages.saveKey,
		});
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(bytes);
	});

});
