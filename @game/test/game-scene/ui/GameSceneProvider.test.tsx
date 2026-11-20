// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import {
	createResourceFn,
	createSurfaceFn,
	isTextureReleasedFn,
	releaseBitmap,
	retireBitmapFn,
} from "./GameSceneProvider.test/fixture";

const MaterialUids = {
	firstMaterial: 301,
	firstArtwork: 302,
	remountMaterial: 303,
	remountArtwork: 304,
	lateFailureMaterial: 305,
	lateFailureArtwork: 306,
	siblingMaterial: 307,
	siblingArtwork: 308,
};

const acquireTextureFn = (
	{ textures }: ReturnType<ReturnType<typeof createSurfaceFn>["readCapabilitiesFn"]>,
	materialUid: number,
	artworkUid: number,
	albedo: string,
) =>
	Effect.runPromise(
		textures.acquireMaterialFn(
			createTestArtworkMaterial({
				materialUid,
				artworkUid,
				albedo: `data:application/octet-stream,${albedo}`,
			}),
		).textureFx,
	);

it("keeps exact capability ownership through StrictMode, late unmount failure and renderer shutdown", async () => {
	{
		const resource = createResourceFn();
		const reportFn = vi.spyOn(resource.game, "reportCriticalFailureFn");
		const errors = vi.spyOn(console, "error");
		const surface = createSurfaceFn();
		await act(async () =>
			surface.renderFn([
				resource.game,
			]),
		);
		const initial = surface.readCapabilitiesFn(resource.game);
		const firstTexture = await acquireTextureFn(
			initial,
			MaterialUids.firstMaterial,
			MaterialUids.firstArtwork,
			"first",
		);
		expect(isTextureReleasedFn(firstTexture)).toBe(false);
		expect(releaseBitmap).not.toHaveBeenCalled();

		await act(async () => surface.renderFn([]));
		await vi.waitFor(() => expect(isTextureReleasedFn(firstTexture)).toBe(true));
		expect(resource.game.presentation.isRetiredFn()).toBe(false);
		expect(resource.getCriticalFailureFn()).toBeNull();

		await act(async () =>
			surface.renderFn([
				resource.game,
			]),
		);
		const remounted = surface.readCapabilitiesFn(resource.game);
		expect(remounted).not.toBe(initial);
		const secondTexture = await acquireTextureFn(
			remounted,
			MaterialUids.remountMaterial,
			MaterialUids.remountArtwork,
			"remount",
		);
		await act(async () => {
			await Effect.runPromise(resource.game.disposeWithoutSaveFx);
		});
		expect(isTextureReleasedFn(secondTexture)).toBe(true);
		expect(releaseBitmap).toHaveBeenCalledTimes(2);
		expect(resource.game.presentation.isRetirementCompleteFn()).toBe(true);
		expect(resource.getCriticalFailureFn()).toBeNull();
		expect(reportFn).not.toHaveBeenCalled();
		expect(errors).not.toHaveBeenCalled();
	}
	releaseBitmap.mockClear();
	const resource = createResourceFn();
	const sibling = createResourceFn();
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
	const siblingCapabilities = surface.readCapabilitiesFn(sibling.game);
	const texture = await acquireTextureFn(
		surface.readCapabilitiesFn(resource.game),
		MaterialUids.lateFailureMaterial,
		MaterialUids.lateFailureArtwork,
		"late-failure",
	);
	const siblingTexture = await acquireTextureFn(
		siblingCapabilities,
		MaterialUids.siblingMaterial,
		MaterialUids.siblingArtwork,
		"sibling",
	);
	const defect = new Error("Texture unload failed after Board unmount");
	releaseBitmap.mockImplementation((bitmap) => {
		retireBitmapFn(bitmap);
		if (bitmap === texture.image) throw defect;
	});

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
	expect(resource.game.failStopFn).toHaveBeenCalledWith("presentation", cause);
	expect(resource.getCriticalFailureFn()?.operation).toBe("game-presentation");
	expect(resource.getCriticalFailureFn()?.cause).toBe(cause);

	const retirement = await Effect.runPromiseExit(resource.game.presentation.retireFx);
	if (!Exit.isFailure(retirement)) throw new Error("Failed mount retirement was lost.");
	expect(retirement.cause).toBe(cause);
	const disposal = await Effect.runPromiseExit(resource.game.disposeWithoutSaveFx);
	if (!Exit.isFailure(disposal))
		throw new Error("Game disposal lost presentation cleanup failure.");
	// Disposal adds its own Effect stack annotation to the retained reasons.
	expect(disposal.cause.reasons).toEqual(reasons);
	expect(releaseBitmap).toHaveBeenCalledTimes(1);
	expect(isTextureReleasedFn(siblingTexture)).toBe(false);
	expect(sibling.getCriticalFailureFn()).toBeNull();
	expect(siblingReportFn).not.toHaveBeenCalled();

	await RendererRuntime.dispose();
	expect(isTextureReleasedFn(siblingTexture)).toBe(true);
	expect(releaseBitmap).toHaveBeenCalledTimes(2);
	expect(sibling.getCriticalFailureFn()).toBeNull();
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
});
