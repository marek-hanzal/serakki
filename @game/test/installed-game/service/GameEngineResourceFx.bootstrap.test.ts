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
		).rejects.toThrow("exact failed bootstrap receipt");

		await expect(harness.open("package:second")).rejects.toBe(bootstrapFailure);
		expect(createResourceFx).toHaveBeenCalledOnce();

		await harness.discardFailed(receipt);
		await expect(harness.open("package:second")).resolves.toBe(secondResource);
		expect(createResourceFx).toHaveBeenCalledTimes(2);
	});
	it("keeps the save when bootstrap failure also contains a defect", async () => {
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
		await harness.discardFailed(harness.failure());
		expect(clearSaveFx).not.toHaveBeenCalled();
	});
	it("keeps a save whose key belongs to another package", async () => {
		const foreignFailure = new GameSaveBootstrapError({
			cause: new Error("invalid save"),
			saveKey: {
				packageId: "package:foreign",
			},
		});
		const clearSaveFx = vi.fn(() => Effect.void);
		const harness = createHarness(() => Effect.fail(foreignFailure), clearSaveFx);
		await expect(harness.open("package:owner")).rejects.toBe(foreignFailure);

		await harness.discardFailed(harness.failure());
		expect(clearSaveFx).not.toHaveBeenCalled();
	});
	it("names the last admitted package for support exports after its Game is gone", async () => {
		const resource = makeResource({
			packageId: "package:played",
		});
		const createResourceFx = vi
			.fn()
			.mockReturnValueOnce(Effect.succeed(resource))
			.mockReturnValueOnce(Effect.fail(new Error("bootstrap failed")));
		const harness = createHarness(createResourceFx);
		const lastPackageId = () => Effect.runSync(harness.service.lastPackageIdFx);
		expect(lastPackageId()).toBeNull();

		await harness.open("package:played");
		await harness.release(resource);
		expect(harness.current()._tag).toBe("Idle");
		expect(lastPackageId()).toBe("package:played");

		await expect(harness.open("package:failed")).rejects.toThrow("bootstrap failed");
		expect(lastPackageId()).toBe("package:failed");
	});
});
