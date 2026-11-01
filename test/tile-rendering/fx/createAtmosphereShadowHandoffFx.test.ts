// @vitest-environment jsdom
import { Effect } from "effect";
import {
	Application,
	Container,
	Matrix,
	Mesh,
	Rectangle,
	RenderTexture,
	UniformGroup,
	Texture,
} from "pixi.js";
import { expect, it, vi } from "vitest";
import { createAtmosphereShadowHandoffFx } from "~/tile-rendering/fx/createAtmosphereShadowHandoffFx";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";

// Native pixels are separate; this protects the lazy budget, reprojection, replacement and retirement seam.
it("keeps two lazy shadow snapshots through repeated retarget, resize, failure and close", () => {
	const app = new Application();
	const renderFn = vi.fn<(options: { container: Container; target: RenderTexture }) => void>();
	Object.defineProperty(app, "renderer", {
		value: {
			screen: new Rectangle(0, 0, 800, 600),
			render: renderFn,
		},
	});
	const application: PixiApplicationOwner = {
		app,
		stage: app.stage,
		closeFx: Effect.void,
		readCanvasPointFn: () => null,
		addResizeListenerFx: () => Effect.succeed(() => {}),
		frames: {
			closeFx: Effect.void,
			invalidateFx: Effect.void,
			flushFx: Effect.void,
			reportCriticalFailureFn: () => {},
			addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
			scheduleFx: () => Effect.succeed(() => {}),
			scheduleAfterRenderFx: () => Effect.succeed(() => {}),
		},
	};
	const owner = Effect.runSync(createAtmosphereShadowHandoffFx(application));
	const mask = RenderTexture.create({
		width: 800,
		height: 600,
	});
	const frame: createAtmosphereShadowHandoffFx.Frame = {
		width: 800,
		height: 600,
		resolution: 1,
		camera: new Matrix(),
	};
	expect(Effect.runSync(owner.renderFx(mask, frame))).toBe(mask);
	expect(renderFn).not.toHaveBeenCalled();
	Effect.runSync(owner.captureFx);
	const buffers = new Set<Texture>([
		renderFn.mock.lastCall![0].target,
	]);
	let result: Texture = mask;
	for (let index = 0; index < 40; index++) {
		result = Effect.runSync(
			owner.renderFx(mask, {
				...frame,
				progress: 0.5,
			}),
		);
		buffers.add(result);
		const calls = renderFn.mock.calls.length;
		Effect.runSync(owner.captureFx);
		expect(renderFn).toHaveBeenCalledTimes(calls);
	}
	expect(buffers.size).toBe(2);
	const resized = {
		...frame,
		width: 1200,
		height: 900,
		camera: new Matrix(2, 0, 0, 2, 20, 30),
		progress: 0,
	};
	result = Effect.runSync(owner.renderFx(mask, resized));
	expect(result.width).toBe(1200);
	expect(result.height).toBe(900);
	const mesh = renderFn.mock.lastCall![0].container;
	if (!(mesh instanceof Mesh) || !(mesh.shader.resources.capture instanceof UniformGroup))
		throw new Error("Missing shadow capture uniforms");
	const uniforms = mesh.shader.resources.capture.uniforms;
	expect([
		...uniforms.uCapture,
	]).toEqual([
		800,
		600,
		0,
		0,
	]);
	expect(
		uniforms.uMapping.apply({
			x: 20,
			y: 30,
		}),
	).toEqual({
		x: 0,
		y: 0,
	});
	renderFn.mockImplementationOnce(() => {
		throw new Error("GPU composition failed");
	});
	expect(() => Effect.runSync(owner.renderFx(mask, resized))).toThrow("GPU composition failed");
	expect(
		[
			...buffers,
		].every((texture) => !texture.destroyed),
	).toBe(true);
	expect(Effect.runSync(owner.renderFx(mask, frame))).toBe(mask);
	expect(
		[
			...buffers,
		].every((texture) => texture.width === 1 && texture.height === 1),
	).toBe(true);
	Effect.runSync(owner.closeFx);
	Effect.runSync(owner.closeFx);
	const count = renderFn.mock.calls.length;
	Effect.runSync(owner.captureFx);
	Effect.runSync(owner.renderFx(mask, resized));
	expect(renderFn).toHaveBeenCalledTimes(count);
	expect(
		[
			...buffers,
		].every((texture) => texture.destroyed),
	).toBe(true);
	mask.destroy(true);
});
