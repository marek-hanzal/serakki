import { describe, expect, it, vi } from "vitest";
import { Deferred, Effect, Exit } from "effect";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";

import { createHarness, makeResource } from "./GameEngineResourceFx.test/fixture";

const saveFailure = new GameSaveBootstrapError({
	cause: new Error("invalid save"),
	saveKey: {
		packageId: "package:save",
	},
});

describe("GameEngineResourceFx / failed-save recovery", () => {
	it("preserves exact failed-save recovery", async () => {
		const recoveredResource = makeResource({
			packageId: "package:save",
		});
		const createAfterRecovery = vi
			.fn()
			.mockReturnValueOnce(Effect.fail(saveFailure))
			.mockReturnValueOnce(Effect.succeed(recoveredResource));
		const clear = vi.fn();
		const clearSaveFx = vi
			.fn()
			.mockReturnValueOnce(Effect.fail(new Error("clear failed")))
			.mockReturnValueOnce(Effect.sync(clear));
		const harness = createHarness(createAfterRecovery, clearSaveFx);
		await expect(harness.open("package:save")).rejects.toBe(saveFailure);
		const receipt = harness.failure();
		const replacement = await harness.openExit("package:other");
		expect(Exit.isFailure(replacement) && replacement.cause).toEqual(receipt.cause);
		expect(clearSaveFx).not.toHaveBeenCalled();
		expect(createAfterRecovery).toHaveBeenCalledOnce();
		await expect(harness.discardFailed(receipt)).rejects.toThrow("Verified save failures");
		await expect(
			harness.recoverFailedSave({
				...receipt,
			}),
		).rejects.toThrow("exact verified bootstrap save failure");
		await expect(harness.recoverFailedSave(receipt)).rejects.toThrow("clear failed");
		expect(harness.failure()).toBe(receipt);
		await harness.recoverFailedSave(receipt);
		expect(clearSaveFx).toHaveBeenNthCalledWith(1, saveFailure.saveKey);
		expect(clearSaveFx).toHaveBeenNthCalledWith(2, saveFailure.saveKey);
		expect(clear).toHaveBeenCalledOnce();
		await expect(harness.open("package:save")).resolves.toBe(recoveredResource);
	});
	it("settles failed-save recovery after its caller is interrupted", async () => {
		const recoveredResource = makeResource({
			packageId: "package:save",
		});
		const createResourceFx = vi
			.fn()
			.mockReturnValueOnce(Effect.fail(saveFailure))
			.mockReturnValueOnce(Effect.succeed(recoveredResource));
		const clearGate = Effect.runSync(Deferred.make<void>());
		const clearSaveFx = vi.fn(() => Deferred.await(clearGate));
		const harness = createHarness(createResourceFx, clearSaveFx);
		await expect(harness.open("package:save")).rejects.toBe(saveFailure);

		const interruptedCaller = harness.startRecovery(harness.failure());
		void interruptedCaller.promise.catch(() => undefined);
		await vi.waitFor(() => expect(clearSaveFx).toHaveBeenCalledOnce());
		await interruptedCaller.interrupt();
		const opening = harness.open("package:save");

		Effect.runSync(Deferred.succeed(clearGate, undefined));
		await expect(opening).resolves.toBe(recoveredResource);
		expect(clearSaveFx).toHaveBeenCalledOnce();
		expect(clearSaveFx).toHaveBeenCalledWith(saveFailure.saveKey);
	});
});
