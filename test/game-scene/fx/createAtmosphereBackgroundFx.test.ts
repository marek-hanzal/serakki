// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
import { Group, Scene, Mesh, RenderTarget, type Texture, type Object3D } from "three/webgpu";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
const whiteTexture = createTestTexture();
import { expect, it, vi } from "vitest";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";

it("refreshes changed Material bytes, bounds edited palettes and retires a cold lease before late completion", async () => {
	const backgroundScene = new Scene(),
		stage = new Group();
	let currentTarget: RenderTarget | null = null;
	const captures = new Set<RenderTarget>(),
		disposed = new Set<RenderTarget>();
	const renderFn = vi.fn((object: Object3D) => {
		if (object instanceof Mesh && currentTarget !== null) captures.add(currentTarget);
	});
	const renderer = {
		autoClear: true,
		getPixelRatio: () => 1,
		getRenderTarget: () => currentTarget,
		setRenderTarget: (target: RenderTarget | null) => {
			currentTarget = target;
			if (target !== null) target.addEventListener("dispose", () => disposed.add(target));
		},
		render: renderFn,
	};
	let beforeRenderFn: () => void = () => undefined;
	const application = {
		renderer,
		backgroundScene,
		stage,
		screen: {
			width: 800,
			height: 600,
		},
		view: {
			x: 0,
			y: 0,
			scale: 1,
		},
		readCanvasPointFn: () => null,
		addResizeListenerFx: () => Effect.succeed(() => undefined),
		closeFx: Effect.void,
		frames: {
			closeFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.void,
			reportCriticalFailureFn: () => undefined,
			addBeforeRenderListenerFx: (listenerFn: () => void) =>
				Effect.sync(() => {
					beforeRenderFn = listenerFn;
					return () => {
						beforeRenderFn = () => undefined;
					};
				}),
			scheduleFx: () => Effect.succeed(() => undefined),
			scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This native-resource proof replaces renderer submission while exercising actual Three textures, materials and scene ownership.
	} as unknown as SceneApplication;
	const cold = Effect.runSync(Deferred.make<Texture>());
	let block = false;
	const releaseFn = vi.fn();
	const acquireFn = vi.fn(
		(): TextureStore.Lease => ({
			textureFx: block ? Deferred.await(cold) : Effect.succeed(whiteTexture),
			shadowTextureFx: Effect.succeed(undefined),
			occlusionTextureFx: Effect.succeed(undefined),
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
	const root = backgroundScene;
	const firstSprite = root.children[0];
	if (!(firstSprite instanceof Mesh)) throw new Error("Missing background pose");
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
		expect(root.children).toHaveLength(2);
	}
	expect(captures.size).toBe(2);
	const capturedCalls = renderFn.mock.calls.length;
	application.view.x = 40;
	application.view.y = 70;
	application.view.scale = 0.5;
	application.screen.width = 1000;
	beforeRenderFn();
	expect(renderFn).toHaveBeenCalledTimes(capturedCalls);
	expect(root.children).toHaveLength(2);
	const firstRenderCount = renderFn.mock.calls.length;
	await Effect.runPromise(owner.prepareFx(lightingFn(background), resolveMaterialFx));
	expect(renderFn).toHaveBeenCalledTimes(firstRenderCount);
	material = {
		...material,
		albedo: "background-v2",
	};
	await Effect.runPromise(owner.prepareFx(lightingFn(background), resolveMaterialFx));
	expect(renderFn.mock.calls.length).toBeGreaterThan(firstRenderCount);
	expect(firstSprite.parent).toBeNull();
	expect(
		[
			...captures,
		].every((target) => disposed.has(target)),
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
		expect(root.children).toHaveLength(2);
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
	Effect.runSync(Deferred.succeed(cold, whiteTexture));
	await Effect.runPromise(owner.closeFx);
	beforeRenderFn();
	expect(root.children).toHaveLength(0);
});
