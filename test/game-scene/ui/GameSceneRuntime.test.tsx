// @vitest-environment jsdom

import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { Cause, Effect, Exit, SubscriptionRef } from "effect";
import { act } from "react";
import { isTestTextureDisposed } from "~test/tile-rendering/support/createTestTexture";
import { expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createStudioBoardGameFx } from "~/studio-board/fx/createStudioBoardGameFx";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import {
	acquireBoardFn,
	createSurfaceFn,
	parser,
	project,
	readOwnerFn,
	resources,
} from "./GameSceneRuntime.test/fixture";

// This proof exercises native media retirement and real host ownership; gameplay is a finite client port.
vi.mock("~/game-worker/fx/createGameWorkerClientFx", () => ({
	createGameWorkerClientFx: () => Effect.succeed(createGameWorkerClientFixture().client),
}));

it("keeps exact capability ownership through StrictMode, late unmount failure and renderer shutdown", async () => {
	{
		const resource = await acquireBoardFn();
		const reportFn = vi.spyOn(resource.game, "reportCriticalFailureFn");
		const errors = vi.spyOn(console, "error");
		const surface = createSurfaceFn();
		await act(async () =>
			surface.renderFn([
				resource.game,
			]),
		);
		const initial = surface.readCapabilitiesFn(resource.game);
		const firstTexture = await Effect.runPromise(
			initial.textures.acquireMaterialFn(
				createTestArtworkMaterial("serakki://scene-runtime/first"),
			).textureFx,
		);
		expect(isTestTextureDisposed(firstTexture)).toBe(false);
		expect(parser.unload).not.toHaveBeenCalled();

		await act(async () => surface.renderFn([]));
		await vi.waitFor(() => expect(isTestTextureDisposed(firstTexture)).toBe(true));
		expect(resource.game.presentation.isRetiredFn()).toBe(false);
		expect(resource.game.getFatalErrorFn()).toBeNull();
		expect(resource.getCriticalFailureFn()).toBeNull();

		await act(async () =>
			surface.renderFn([
				resource.game,
			]),
		);
		const remounted = surface.readCapabilitiesFn(resource.game);
		expect(remounted).not.toBe(initial);
		const secondTexture = await Effect.runPromise(
			remounted.textures.acquireMaterialFn(
				createTestArtworkMaterial("serakki://scene-runtime/remount"),
			).textureFx,
		);
		await act(async () => {
			await Effect.runPromise(readOwnerFn().releaseCurrentFx);
		});
		expect(isTestTextureDisposed(secondTexture)).toBe(true);
		expect(parser.unload).toHaveBeenCalledTimes(2);
		expect(SubscriptionRef.getUnsafe(readOwnerFn().state)).toEqual({
			type: "idle",
		});
		expect(resource.game.presentation.isRetirementCompleteFn()).toBe(true);
		expect(reportFn).not.toHaveBeenCalled();
		expect(errors).not.toHaveBeenCalled();
	}
	parser.unload.mockClear();
	const resource = await acquireBoardFn();
	const sibling = await RendererRuntime.runPromise(
		createStudioBoardGameFx({
			project,
			startPaused: true,
		}).pipe(Effect.flatMap((game) => createGameEngineResourceFx(game))),
	);
	resources.push(sibling);
	const reportFn = vi.spyOn(resource.game, "reportCriticalFailureFn");
	const siblingReportFn = vi.spyOn(sibling.game, "reportCriticalFailureFn");
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const surface = createSurfaceFn();
	await act(async () =>
		surface.renderFn([
			resource.game,
			sibling.game,
		]),
	);
	const capabilities = surface.readCapabilitiesFn(resource.game);
	const siblingCapabilities = surface.readCapabilitiesFn(sibling.game);
	const texture = await Effect.runPromise(
		capabilities.textures.acquireMaterialFn(
			createTestArtworkMaterial("serakki://scene-runtime/late-failure"),
		).textureFx,
	);
	const siblingTexture = await Effect.runPromise(
		siblingCapabilities.textures.acquireMaterialFn(
			createTestArtworkMaterial("serakki://scene-runtime/sibling"),
		).textureFx,
	);
	const defect = new Error("Texture unload failed after Board unmount");
	parser.unload.mockImplementation((current) => {
		if (current === texture) {
			current.dispatchEvent({
				type: "dispose",
			});
			throw defect;
		}
		current.dispatchEvent({
			type: "dispose",
		});
	});
	{
		const ready = SubscriptionRef.getUnsafe(readOwnerFn().state);
		expect(SubscriptionRef.getUnsafe(readOwnerFn().state)).toBe(ready);
		expect(resource.game.presentation.isRetiredFn()).toBe(false);
		expect(resource.getCriticalFailureFn()).toBeNull();

		await act(async () =>
			surface.renderFn([
				sibling.game,
			]),
		);
		await vi.waitFor(() => expect(reportFn).toHaveBeenCalledOnce());
		const cause: unknown = reportFn.mock.calls[0]?.[1];
		if (!Cause.isCause(cause)) throw new Error("Missing complete cleanup Cause.");
		const reasons = [
			expect.objectContaining({
				_tag: "Interrupt",
				fiberId: cause.reasons.find(Cause.isInterruptReason)?.fiberId,
			}),
			expect.objectContaining({
				_tag: "Die",
				defect,
			}),
		];
		expect(cause.reasons).toEqual(reasons);
		expect(cause.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(resource.game.failStopFn).toHaveBeenCalledWith("presentation", cause);
		expect(resource.getCriticalFailureFn()?.operation).toBe("game-presentation");
		expect(resource.getCriticalFailureFn()?.cause).toBe(cause);

		const retirement = await Effect.runPromiseExit(resource.game.presentation.retireFx);
		if (!Exit.isFailure(retirement)) throw new Error("Failed mount retirement was lost.");
		expect(retirement.cause).toBe(cause);
		const release = await Effect.runPromiseExit(readOwnerFn().releaseCurrentFx);
		if (!Exit.isFailure(release)) throw new Error("Canonical release lost cleanup failure.");
		// The canonical operation adds its own Effect stack annotation to the retained reasons.
		expect(release.cause.reasons).toEqual(reasons);
		expect(release.cause.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(SubscriptionRef.getUnsafe(readOwnerFn().state)).toMatchObject({
			type: "fatal",
			cause: {
				reasons,
			},
		});
		expect(parser.unload).toHaveBeenCalledTimes(1);
		expect(isTestTextureDisposed(siblingTexture)).toBe(false);
		expect(sibling.game.getFatalErrorFn()).toBeNull();
		expect(sibling.getCriticalFailureFn()).toBeNull();
		expect(siblingReportFn).not.toHaveBeenCalled();

		const shutdown = await Effect.runPromiseExit(RendererRuntime.disposeEffect);
		if (!Exit.isFailure(shutdown)) throw new Error("Renderer shutdown lost cleanup failure.");
		expect(shutdown.cause.reasons).toEqual([
			expect.objectContaining({
				_tag: "Die",
				defect: expect.objectContaining({
					reasons,
				}),
			}),
		]);
		const shutdownDefect = shutdown.cause.reasons.find(Cause.isDieReason)?.defect;
		if (!Cause.isCause(shutdownDefect)) throw new Error("Missing renderer cleanup Cause.");
		expect(shutdownDefect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(isTestTextureDisposed(siblingTexture)).toBe(true);
		expect(parser.unload).toHaveBeenCalledTimes(2);
		expect(sibling.game.getFatalErrorFn()).toBeNull();
		expect(siblingReportFn).not.toHaveBeenCalled();
		expect(reportFn).toHaveBeenCalledOnce();
		expect(
			Effect.runSync(
				siblingCapabilities.interaction.registerFx({
					cancelFn: () => undefined,
					closeFx: Effect.void,
				}),
			),
		).toBeNull();
	}
});
