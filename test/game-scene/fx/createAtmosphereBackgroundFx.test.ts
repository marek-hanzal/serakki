// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
import { Mesh, type Texture } from "three/webgpu";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
const whiteTexture = createTestTexture();
import { expect, it, vi } from "vitest";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import { createBackgroundHarnessFn } from "~test/game-scene/fx/createAtmosphereBackgroundFx.test/createBackgroundHarnessFn";

const lightingFn = (
	background: AtmosphereBackgroundSchema.Type,
): AtmosphereLightingSchema.Type => ({
	shadowCapacity: 1,
	frames: [
		{
			uid: "point-0",
			title: "All day",
			time: 0,
			blend: {
				duration: 0,
				angle: null,
				irregularity: 0,
			},
			frame: {
				background,
				board: {
					color: "#FFFFFF",
					intensity: 0,
				},
				items: {
					color: "#FFFFFF",
					intensity: 0,
				},
				maxBrightness: 0,
				saturation: 1,
				bloom: 0,
			},
		},
	],
});

it("refreshes changed Material bytes, bounds edited palettes and retires a cold lease before late completion", async () => {
	const { application, beforeRenderFn, captures, disposed, renderFn } =
		createBackgroundHarnessFn();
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
	const resolveMaterialFx = () => Effect.succeed(material);
	await Effect.runPromise(
		owner.prepareFx(
			[
				lightingFn(background),
			],
			resolveMaterialFx,
		),
	);
	samples = [
		{
			background,
			weight: 1,
		},
	];
	beforeRenderFn();
	const root = application.backgroundScene;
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
	await Effect.runPromise(
		owner.prepareFx(
			[
				lightingFn(background),
			],
			resolveMaterialFx,
		),
	);
	expect(renderFn).toHaveBeenCalledTimes(firstRenderCount);
	material = {
		...material,
		surface: "background-v2",
	};
	const staged = Effect.runSync(Deferred.make<void>());
	const accept = Effect.runSync(Deferred.make<void>());
	const changed = Effect.runFork(
		owner.prepareFx(
			[
				lightingFn(background),
			],
			resolveMaterialFx,
			(publishPaletteFx) =>
				Effect.gen(function* () {
					yield* Deferred.succeed(staged, undefined);
					yield* Deferred.await(accept);
					yield* publishPaletteFx;
				}),
		),
	);
	try {
		await Effect.runPromise(Deferred.await(staged));
		beforeRenderFn();
		expect(firstSprite.parent).toBe(root);
		expect(
			[
				...captures,
			].every((target) => !disposed.has(target)),
		).toBe(true);
		await Effect.runPromise(Deferred.succeed(accept, undefined));
		await Effect.runPromise(Fiber.join(changed));
	} finally {
		await Effect.runPromise(Fiber.interrupt(changed));
	}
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
		await Effect.runPromise(
			owner.prepareFx(
				[
					lightingFn(edited),
				],
				resolveMaterialFx,
			),
		);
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
			[
				lightingFn({
					...background,
				}),
			],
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

it("preserves repeated retarget weights through clock handoff display and capture without merging distinct UV or capture slots", async () => {
	const { application, beforeRenderFn, rendered, readPoseFn } = createBackgroundHarnessFn();
	const a: AtmosphereBackgroundSchema.Type = {
		visible: true,
		bloom: 1,
		scale: 2,
		color: "#112233",
		illumination: {
			color: "#FFFFFF",
			intensity: 0.5,
		},
		maxBrightness: 1,
		saturation: 1,
	};
	// Equal authored values still have separate appearance identities.
	const b = {
		...a,
	};
	const lightingA = {
		...lightingFn(a),
		backgroundPeriod: 1,
	};
	const lightingB = {
		...lightingFn(b),
		backgroundPeriod: 1,
	};
	const sampled = sampleAtmosphereBackgroundFn(
		{
			lighting: lightingA,
			transition: {
				progress: 0.5,
				sweep: {
					angle: null,
					irregularity: 0,
					softness: 0.2,
				},
				blend: {
					source: {
						atmospheres: [
							{
								atmosphereUid: "A",
								weight: 0.5,
							},
							{
								atmosphereUid: "B",
								weight: 0.5,
							},
						],
					},
					atmospheres: [
						{
							lighting: lightingA,
							weight: 0.5,
						},
						{
							lighting: lightingB,
							weight: 0.5,
						},
					],
				},
			},
		},
		360,
	);
	expect(sampled.map(({ weight }) => weight)).toEqual([
		0.25,
		0.25,
		0.5,
	]);
	expect(sampled[0]?.background).toBe(sampled[2]?.background);
	// The accepted-clock handoff blends the same canonical retarget at two drift offsets.
	let samples: readonly AtmosphereBackgroundSample[] = [
		...sampled.map((sample) => ({
			...sample,
			weight: sample.weight * 0.5,
			offset: 0.1,
		})),
		...sampled.map((sample) => ({
			...sample,
			weight: sample.weight * 0.5,
			offset: 0.7,
		})),
	];
	expect(samples.filter(({ background }) => background === a)).toHaveLength(4);
	const unexpectedAcquireFn = (): TextureStore.Lease => {
		throw new Error("Color-only Background acquired a Material");
	};
	const textures: TextureStore = {
		acquireMaterialFn: unexpectedAcquireFn,
		closeFx: Effect.void,
	};
	const owner = Effect.runSync(
		createAtmosphereBackgroundFx({
			application,
			textures,
			readSamplesFn: () => samples,
		}),
	);
	try {
		await Effect.runPromise(
			owner.prepareFx(
				[
					lightingA,
					lightingB,
				],
				() => Effect.fail(new Error("Color-only Material resolved")),
			),
		);
		beforeRenderFn();
		expect(application.backgroundScene.children).toHaveLength(4);
		const aPoses = application.backgroundScene.children.slice(0, 2);
		expect.soft(aPoses.map((pose) => readPoseFn(pose).weights)).toEqual([
			[
				0.375,
			],
			[
				0.375,
			],
		]);
		expect.soft(aPoses.map((pose) => readPoseFn(pose).offsets)).toEqual([
			[
				0.1,
			],
			[
				0.7,
			],
		]);
		expect
			.soft(
				application.backgroundScene.children
					.slice(2)
					.map((pose) => readPoseFn(pose).weights),
			)
			.toEqual([
				[
					0.125,
				],
				[
					0.125,
				],
			]);
		const firstCapture = rendered.length;
		const captured = Effect.runSync(owner.captureFx(samples));
		expect(captured.map(({ weight }) => weight)).toEqual([
			0.75,
			0.25,
		]);
		expect.soft(rendered[firstCapture]?.weights).toEqual([
			0.5,
			0.5,
		]);
		expect.soft(rendered[firstCapture + 1]?.weights).toEqual([
			0.5,
			0.5,
		]);

		// Omitted offset and explicit zero are one base pose; a captured tile is a separate source.
		samples = [
			{
				background: a,
				weight: 0.2,
			},
			{
				background: a,
				weight: 0.3,
				offset: 0,
			},
		];
		beforeRenderFn();
		expect(aPoses.map((pose) => pose.visible)).toEqual([
			true,
			false,
		]);
		expect(readPoseFn(aPoses[0]).weights).toEqual([
			0.5,
		]);
		for (const capture of [
			0,
			1,
		] as const) {
			samples = [
				{
					background: a,
					weight: 0.2,
				},
				{
					background: a,
					weight: 0.3,
					offset: 0,
					capture,
				},
			];
			beforeRenderFn();
			const poses = aPoses.map(readPoseFn);
			expect(aPoses.map((pose) => pose.visible)).toEqual([
				true,
				true,
			]);
			expect(poses.map(({ weights }) => weights)).toEqual([
				[
					0.2,
				],
				[
					0.3,
				],
			]);
			expect(poses[0]?.images[0]).not.toBe(poses[1]?.images[0]);
			const nextCapture = rendered.length;
			expect(Effect.runSync(owner.captureFx(samples))[0]?.weight).toBe(0.5);
			expect(rendered[nextCapture]?.weights).toEqual([
				0.4,
				0.6,
			]);
		}
		// Both ping-pong identities remain distinct even at the same effective offset.
		samples = [
			{
				background: a,
				weight: 0.2,
				capture: 0,
			},
			{
				background: a,
				weight: 0.3,
				capture: 1,
			},
		];
		beforeRenderFn();
		const poses = aPoses.map(readPoseFn);
		expect(aPoses.map((pose) => pose.visible)).toEqual([
			true,
			true,
		]);
		expect(poses.map(({ weights }) => weights)).toEqual([
			[
				0.2,
			],
			[
				0.3,
			],
		]);
		expect(poses[0]?.images[0]).not.toBe(poses[1]?.images[0]);
		expect(application.backgroundScene.children).toHaveLength(4);
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
});
