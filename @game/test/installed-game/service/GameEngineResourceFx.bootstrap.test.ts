import { describe, expect, it, vi } from "vitest";
import { Cause, Effect, Exit } from "effect";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";

import { createHarness, makeResource } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / bootstrap failure", () => {
	it("keeps bootstrap failure sticky across package identities until explicit discard", async () => {
		const bootstrapFailure = new Error("bootstrap failed");
		const secondResource = makeResource({
			packageId: "package:second",
		});
		const createResourceFx = vi
			.fn()
			.mockReturnValueOnce(Effect.fail(bootstrapFailure))
			.mockReturnValueOnce(Effect.succeed(secondResource));
		const harness = createHarness(createResourceFx);
		await expect(harness.open("package:first")).rejects.toBe(bootstrapFailure);
		const receipt = harness.failure();
		expect(receipt.packageId).toBe("package:first");
		await expect(
			harness.discardFailed({
				...receipt,
			}),
		).rejects.toThrow("exact failed bootstrap resource");

		await expect(harness.open("package:second")).rejects.toBe(bootstrapFailure);
		expect(createResourceFx).toHaveBeenCalledOnce();

		await harness.discardFailed(receipt);
		await expect(harness.open("package:second")).resolves.toBe(secondResource);
		expect(createResourceFx).toHaveBeenCalledTimes(2);
	});
	it("rejects save recovery when bootstrap failure also contains a defect", async () => {
		const saveFailure = new GameSaveBootstrapError({
			cause: new Error("invalid save"),
			saveKey: {
				packageId: "package:mixed",
			},
		});
		const mixedCause = Cause.combine(
			Cause.fail(saveFailure),
			Cause.die(new Error("bootstrap defect")),
		);
		const clearSaveFx = vi.fn(() => Effect.void);
		const harness = createHarness(() => Effect.failCause(mixedCause), clearSaveFx);
		const exit = await harness.openExit("package:mixed");

		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(Cause.hasFails(exit.cause)).toBe(true);
			expect(Cause.hasDies(exit.cause)).toBe(true);
		}
		const receipt = harness.failure();
		await expect(harness.recoverFailedSave(receipt)).rejects.toThrow(
			"exact verified bootstrap save failure",
		);
		expect(clearSaveFx).not.toHaveBeenCalled();
		await harness.discardFailed(receipt);
	});
});
