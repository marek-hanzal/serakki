import { describe, expect, it, vi } from "vitest";
import { Cause, Effect, Exit, Option } from "effect";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";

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
	it("replays bootstrap defects as defects until their failed state is discarded", async () => {
		const defect = new Error("bootstrap defect");
		const createResourceFx = vi.fn(() => Effect.die(defect));
		const harness = createHarness(createResourceFx);
		const firstExit = await harness.openExit("package:defect");
		const secondExit = await harness.openExit("package:other");

		for (const exit of [
			firstExit,
			secondExit,
		]) {
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(Cause.hasDies(exit.cause)).toBe(true);
				expect(Cause.squash(exit.cause)).toBe(defect);
				expect(Cause.findErrorOption(exit.cause)._tag).toBe("None");
			}
		}
		expect(createResourceFx).toHaveBeenCalledOnce();
		const receipt = harness.failure();
		await expect(harness.recoverFailedSave(receipt)).rejects.toThrow(
			"exact verified bootstrap save failure",
		);
		await harness.discardFailed(receipt);
		expect(harness.current()._tag).toBe("Idle");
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
	it("replays a mixed critical bootstrap Cause without collapsing its defect", async () => {
		const criticalFailure = new CriticalGameLifecycleError({
			operation: "engine-ownership",
			cause: new Error("bootstrap ownership failure"),
		});
		const mixedCause = Cause.combine(
			Cause.fail(criticalFailure),
			Cause.die(new Error("bootstrap defect")),
		);
		const createResourceFx = vi.fn(() => Effect.failCause(mixedCause));
		const harness = createHarness(createResourceFx);

		const firstExit = await harness.openExit("package:mixed-critical");
		const secondExit = await harness.openExit("package:other");
		for (const exit of [
			firstExit,
			secondExit,
		]) {
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(Cause.hasDies(exit.cause)).toBe(true);
				expect(Cause.findErrorOption(exit.cause)).toEqual(Option.some(criticalFailure));
			}
		}
		expect(createResourceFx).toHaveBeenCalledOnce();
		await harness.discardFailed(harness.failure());
	});
});
