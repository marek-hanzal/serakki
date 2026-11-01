// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
import { Application, Rectangle, Texture, TilingSprite, Container, RenderTexture } from "pixi.js";
import { expect, it, vi } from "vitest";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";

it("refreshes changed Material bytes, bounds edited palettes and retires a cold lease before late completion", async () => {
	const app = new Application();
	const renderFn = vi.fn((options: { container: Container; target: RenderTexture }) => {
		for (const child of options.container.children) {
			if (child instanceof TilingSprite && child.alpha > 0)
				expect(child.texture).not.toBe(options.target);
		}
	});
	// Exercise the real ownership and texture objects; native GPU pixels have a separate renderer proof.
	Object.defineProperty(app, "renderer", {
		value: {
			screen: new Rectangle(0, 0, 800, 600),
			render: renderFn,
		},
	});
	let beforeRenderFn: () => void = () => undefined;
	const application: PixiApplicationOwner = {
		app,
		stage: app.stage,
		readCanvasPointFn: () => null,
		addResizeListenerFx: () => Effect.succeed(() => undefined),
		closeFx: Effect.void,
		frames: {
			closeFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.void,
			reportCriticalFailureFn: () => undefined,
			addBeforeRenderListenerFx: (listenerFn) =>
				Effect.sync(() => {
					beforeRenderFn = listenerFn;
					return () => {
						beforeRenderFn = () => undefined;
					};
				}),
			scheduleFx: () => Effect.succeed(() => undefined),
			scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		},
	};
	const cold = Effect.runSync(Deferred.make<Texture>());
	let block = false;
	const releaseFn = vi.fn();
	const acquireFn = vi.fn(
		(): TextureStore.Lease => ({
			textureFx: block ? Deferred.await(cold) : Effect.succeed(Texture.WHITE),
			shadowTextureFx: Effect.succeed(Texture.EMPTY),
			occlusionTextureFx: Effect.succeed(Texture.EMPTY),
			releaseFn,
		}),
	);
	const textures: TextureStore = {
		acquireMaterialFn: acquireFn,
		acquireFn,
		closeFx: Effect.void,
	};
	let samples: readonly AtmosphereBackgroundSample[] = [];
	let material = createTestArtworkMaterial("background-v1");
	const owner = Effect.runSync(
		createAtmosphereBackgroundFx({
			application,
			textures,
			readSamplesFn: () => samples,
		}),
	);
	const background: AtmosphereBackgroundSchema.Type = {
		visible: true,
		bloom: 1,
		materialUid: "background",
		scale: 2,
		color: "#112233",
		illumination: {
			color: "#FFFFFF",
			intensity: 0.5,
		},
		maxBrightness: 1,
		saturation: 1,
	};
	const lightingFn = (background: AtmosphereBackgroundSchema.Type) => [
		{
			type: "off" as const,
			background,
			maxBrightness: 0,
			shadowCapacity: 1,
		},
	];
	const resolveMaterialFx = () => Effect.succeed(material);
	await Effect.runPromise(owner.prepareFx(lightingFn(background), resolveMaterialFx));
	samples = [
		{
			background,
			weight: 1,
		},
	];
	beforeRenderFn();
	const root = app.stage.children[0]!;
	const firstSprite = root.children[1]!;
	if (!(firstSprite instanceof TilingSprite)) throw new Error("Missing background pose");
	const captures = new Set<Texture>();
	// Repeated visible UV blends flatten into the same two periodic targets, never more display poses.
	samples = [
		{
			background,
			weight: 0.4,
			offset: 0.1,
		},
		{
			background,
			weight: 0.6,
			offset: 0.7,
		},
	];
	for (let index = 0; index < 32; index++) {
		const captured = Effect.runSync(owner.captureFx(samples));
		expect(captured).toHaveLength(1);
		if (index === 1) {
			// Motion has not published another frame: both calls still read the displayed cap0+target.
			Effect.runSync(owner.captureFx(samples));
			Effect.runSync(owner.captureFx(samples));
		}
		samples = [
			{
				...captured[0]!,
				weight: 0.5,
			},
			{
				background,
				weight: 0.5,
				offset: index / 32,
			},
		];
		beforeRenderFn();
		captures.add(firstSprite.texture);
		expect(root.children).toHaveLength(3);
	}
	expect(captures.size).toBe(2);
	const capturedCalls = renderFn.mock.calls.length;
	app.stage.position.set(40, 70);
	app.stage.scale.set(0.5);
	app.screen.width = 1000;
	beforeRenderFn();
	expect(renderFn).toHaveBeenCalledTimes(capturedCalls);
	expect(firstSprite.width).toBe(1000);
	const firstRenderCount = renderFn.mock.calls.length;
	await Effect.runPromise(owner.prepareFx(lightingFn(background), resolveMaterialFx));
	expect(renderFn).toHaveBeenCalledTimes(firstRenderCount);
	material = {
		...material,
		albedo: "background-v2",
	};
	await Effect.runPromise(owner.prepareFx(lightingFn(background), resolveMaterialFx));
	expect(renderFn.mock.calls.length).toBeGreaterThan(firstRenderCount);
	expect(firstSprite.destroyed).toBe(true);
	expect(
		[
			...captures,
		].every((texture) => texture.destroyed),
	).toBe(true);
	for (let index = 0; index < 8; index++) {
		const edited = {
			...background,
			scale: 1 + index,
		};
		await Effect.runPromise(owner.prepareFx(lightingFn(edited), resolveMaterialFx));
		samples = [
			{
				background: edited,
				weight: 1,
			},
		];
		beforeRenderFn();
		expect(root.children).toHaveLength(3);
	}
	const releasesBeforeCold = releaseFn.mock.calls.length;
	block = true;
	const pending = Effect.runFork(
		owner.prepareFx(
			lightingFn({
				...background,
			}),
			resolveMaterialFx,
		),
	);
	await vi.waitFor(() => expect(acquireFn.mock.calls.length).toBe(releasesBeforeCold + 1));
	await Effect.runPromise(owner.closeFx);
	expect(Exit.isFailure(await Effect.runPromise(Fiber.await(pending)))).toBe(true);
	expect(releaseFn).toHaveBeenCalledTimes(releasesBeforeCold + 1);
	Effect.runSync(Deferred.succeed(cold, Texture.WHITE));
	await Effect.runPromise(owner.closeFx);
	beforeRenderFn();
	expect(root.destroyed).toBe(true);
	expect(app.stage.children).toHaveLength(0);
});
