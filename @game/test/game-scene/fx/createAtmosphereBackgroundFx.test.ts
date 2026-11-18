// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import {
	Mesh,
	MeshBasicNodeMaterial,
	PlaneGeometry,
	RenderTarget,
	type Texture,
} from "three/webgpu";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
import { expect, it, vi } from "vitest";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import { createBackgroundHarnessFn } from "~test/game-scene/fx/createAtmosphereBackgroundFx.test/createBackgroundHarnessFn";
const Uids = {
	point0: 1010,
	background: 1011,
};

const MaterialUids = {
	backgroundV1Material: 301,
	backgroundV1Artwork: 302,
};

const whiteTexture = createTestTexture();

const lightingFn = (
	background: AtmosphereBackgroundSchema.Type,
): AtmosphereLightingSchema.Type => ({
	shadowCapacity: 1,
	phases: [
		{
			uid: Uids.point0,
			title: "All day",
			time: 0,
			blend: {
				duration: 0,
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
	const { application, beforeRenderFn, captures, disposed, renderFn, readPoseFn } =
		createBackgroundHarnessFn();
	const cold = Effect.runSync(Deferred.make<Texture>());
	let block = false;
	const releaseFn = vi.fn();
	const acquireFn = vi.fn(
		(): TextureStore.Lease => ({
			textureFx: block ? Deferred.await(cold) : Effect.succeed(whiteTexture),
			maskTextureFx: Effect.succeed(undefined),
			releaseFn,
		}),
	);
	const textures: Pick<TextureStore, "acquireMaterialFn"> = {
		acquireMaterialFn: acquireFn,
	};
	let samples: readonly AtmosphereBackgroundSample[] = [];
	let material = createTestArtworkMaterial({
		materialUid: MaterialUids.backgroundV1Material,
		artworkUid: MaterialUids.backgroundV1Artwork,
		albedo: "background-v1",
	});
	const owner = Effect.runSync(
		createAtmosphereBackgroundFx({
			readLayoutFn: () => ({
				x: 0,
				y: 0,
				width: 1600,
				height: 600,
				rows: 0,
				columns: 0,
				cellSize: 640,
			}),
			application,
			textures,
			readSamplesFn: () => samples,
		}),
	);
	const background: AtmosphereBackgroundSchema.Type = {
		visible: true,
		mode: "repeat",
		bloom: 1,
		materialUid: Uids.background,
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
	for (let index = 0; index < 4; index++) {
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
				offset: index / 4,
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
	for (let index = 0; index < 3; index++) {
		const edited: AtmosphereBackgroundSchema.Type = {
			...background,
			mode: index === 0 ? "normal" : "repeat",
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
				offset: 0.7,
			},
		];
		if (index === 0) {
			application.view.x = 100;
			application.view.y = 150;
			beforeRenderFn();
			const centered = readPoseFn(root.children[0]).placements[0];
			expect(centered?.toArray()).toEqual([
				500,
				300,
				560,
				0,
			]);
			application.view.x += 40;
			application.view.y += 80;
			beforeRenderFn();
			expect(readPoseFn(root.children[0]).placements[0]?.toArray()).toEqual([
				510,
				320,
				560,
				0,
			]);
			const captured = Effect.runSync(owner.captureFx(samples));
			samples = captured;
			beforeRenderFn();
			expect(readPoseFn(root.children[0]).placements[0]?.toArray()).toEqual([
				510,
				320,
				560,
				0,
			]);
		}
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

it("preserves transition weights through clock handoff display and capture without merging distinct UV or capture slots", async () => {
	const { application, beforeRenderFn, rendered, readPoseFn } = createBackgroundHarnessFn();
	const a: AtmosphereBackgroundSchema.Type = {
		visible: true,
		mode: "repeat",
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
				from: lightingB,
			},
		},
		360,
	);
	expect(sampled.map(({ weight }) => weight)).toEqual([
		0.5,
		0.5,
	]);
	expect(sampled[0]?.background).not.toBe(sampled[1]?.background);
	// The accepted-clock handoff blends the same canonical transition at two drift offsets.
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
	expect(samples.filter(({ background }) => background === a)).toHaveLength(2);
	const unexpectedAcquireFn = (): TextureStore.Lease => {
		throw new Error("Color-only Background acquired a Material");
	};
	const textures: Pick<TextureStore, "acquireMaterialFn"> = {
		acquireMaterialFn: unexpectedAcquireFn,
	};
	const owner = Effect.runSync(
		createAtmosphereBackgroundFx({
			readLayoutFn: () => ({
				x: 0,
				y: 0,
				width: 0,
				height: 0,
				rows: 0,
				columns: 0,
				cellSize: 640,
			}),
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
				0.25,
			],
			[
				0.25,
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
					0.25,
				],
				[
					0.25,
				],
			]);
		const firstCapture = rendered.length;
		const captured = Effect.runSync(owner.captureFx(samples));
		expect(captured.map(({ weight }) => weight)).toEqual([
			0.5,
			0.5,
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

it("closes every unadopted appearance after a staged publication failure even when the first target cleanup defects", async () => {
	const { application } = createBackgroundHarnessFn();
	const publishFailure = new Error("Rejected staged background publication");
	const cleanupFailure = new Error("First staged background target cleanup failed");
	const targetSelection = vi.spyOn(application.renderer, "setRenderTarget");
	const nativeTargetDisposeFn = RenderTarget.prototype.dispose;
	const targetDisposal = vi.spyOn(RenderTarget.prototype, "dispose");
	targetDisposal.mockImplementationOnce(function (this: RenderTarget) {
		nativeTargetDisposeFn.call(this);
		throw cleanupFailure;
	});
	const poseRemoval = vi.spyOn(Mesh.prototype, "removeFromParent");
	const geometryDisposal = vi.spyOn(PlaneGeometry.prototype, "dispose");
	const materialDisposal = vi.spyOn(MeshBasicNodeMaterial.prototype, "dispose");
	const background: AtmosphereBackgroundSchema.Type = {
		visible: true,
		mode: "repeat",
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
	const owner = Effect.runSync(
		createAtmosphereBackgroundFx({
			readLayoutFn: () => ({
				x: 0,
				y: 0,
				width: 0,
				height: 0,
				rows: 0,
				columns: 0,
				cellSize: 640,
			}),
			application,
			textures: {
				acquireMaterialFn: () => {
					throw new Error("Color-only Background acquired a Material");
				},
			},
			readSamplesFn: () => [],
		}),
	);
	try {
		const exit = await Effect.runPromise(
			Effect.exit(
				owner.prepareFx(
					[
						lightingFn(background),
						lightingFn({
							...background,
						}),
					],
					() => Effect.fail(new Error("Color-only Material resolved")),
					() => Effect.fail(publishFailure),
				),
			),
		);
		await Effect.runPromise(owner.closeFx);
		const targets = targetSelection.mock.calls.flatMap(([target]) =>
			target instanceof RenderTarget
				? [
						target,
					]
				: [],
		);
		const poses = poseRemoval.mock.contexts.filter(
			(pose): pose is Mesh => pose instanceof Mesh,
		);
		expect(targets).toHaveLength(2);
		expect.soft(targetDisposal.mock.contexts).toEqual(targets);
		expect.soft(poseRemoval.mock.contexts).toHaveLength(4);
		expect.soft(new Set(poses).size).toBe(4);
		expect.soft(geometryDisposal.mock.contexts).toEqual(poses.map((pose) => pose.geometry));
		expect.soft(materialDisposal.mock.contexts).toEqual(poses.map((pose) => pose.material));
		expect(application.backgroundScene.children).toHaveLength(0);
		if (Exit.isSuccess(exit)) throw new Error("Background publication unexpectedly succeeded");
		const payloads = [
			...exit.cause.reasons.filter(Cause.isFailReason).map(({ error }) => error),
			...exit.cause.reasons.filter(Cause.isDieReason).map(({ defect }) => defect),
		];
		expect(payloads).toHaveLength(2);
		expect(payloads).toContain(publishFailure);
		expect(payloads).toContain(cleanupFailure);
	} finally {
		targetSelection.mockRestore();
		targetDisposal.mockRestore();
		poseRemoval.mockRestore();
		geometryDisposal.mockRestore();
		materialDisposal.mockRestore();
		await Effect.runPromise(owner.closeFx);
	}
});
