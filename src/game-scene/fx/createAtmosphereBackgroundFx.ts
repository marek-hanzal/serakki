import { Effect, Exit, Fiber, Scope } from "effect";
import { match, P } from "ts-pattern";
import {
	AdditiveBlending,
	Color,
	HalfFloatType,
	Mesh,
	MeshBasicNodeMaterial,
	OrthographicCamera,
	PlaneGeometry,
	QuadMesh,
	RenderTarget,
	RepeatWrapping,
	Scene,
	Vector4,
} from "three/webgpu";
import { positionLocal, screenCoordinate, texture, uniform, uv, vec2, vec4 } from "three/tsl";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import { createArtworkGlowFx } from "~/tile-rendering/fx/createArtworkGlowFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { readBackgroundCameraFn } from "~/game-scene/fn/readBackgroundCameraFn";
import { boardCellSize } from "~/game-scene/constant/boardCellSize";
import { readArtworkMaterialKeyFn } from "~/artwork-material/fn/readArtworkMaterialKeyFn";

export namespace createAtmosphereBackgroundFx {
	export interface Owner {
		readonly prepareFx: (
			definitions: readonly AtmosphereLightingSchema.Type[],
			resolveMaterialFx: (uid: string) => Effect.Effect<ArtworkMaterial, unknown>,
			/** A preview keeps the staged palette here until its whole frame is ready to publish. */
			publishFx?: (publishPaletteFx: Effect.Effect<void>) => Effect.Effect<void, unknown>,
		) => Effect.Effect<void, unknown>;
		readonly captureFx: (
			samples: readonly AtmosphereBackgroundSample[],
		) => Effect.Effect<readonly AtmosphereBackgroundSample[]>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const readBackgroundPosesFn = (
	samples: readonly AtmosphereBackgroundSample[],
	background: AtmosphereBackgroundSchema.Type,
): AtmosphereBackgroundSample[] => {
	const poses: AtmosphereBackgroundSample[] = [];
	for (const sample of samples) {
		if (sample.background !== background || !(sample.weight > 0)) continue;
		const index = poses.findIndex(
			(pose) =>
				pose.capture === sample.capture && (pose.offset ?? 0) === (sample.offset ?? 0),
		);
		const previous = poses[index];
		if (previous === undefined) poses.push(sample);
		else
			poses[index] = {
				...previous,
				weight: previous.weight + sample.weight,
			};
	}
	return poses;
};

const bakeAppearanceFx = Effect.fnUntraced(function* (
	background: AtmosphereBackgroundSchema.Type,
	target: RenderTarget,
	application: SceneApplication,
	textures: Pick<TextureStore, "acquireMaterialFn">,
	artwork: ArtworkMaterial | undefined,
) {
	const renderer = application.renderer;
	const scene = new Scene();
	scene.background = new Color(background.visible ? (background.color ?? "#000000") : "#000000");
	const camera = new OrthographicCamera(0, target.width, target.height, 0, 1, 10);
	camera.position.z = 5;
	const previousTarget = renderer.getRenderTarget(),
		autoClear = renderer.autoClear;
	const renderFx = Effect.sync(() => {
		try {
			renderer.setRenderTarget(target);
			renderer.autoClear = true;
			renderer.render(scene, camera);
		} finally {
			renderer.setRenderTarget(previousTarget);
			renderer.autoClear = autoClear;
		}
	});
	if (!background.visible || artwork === undefined) {
		yield* renderFx;
		return;
	}
	const definition = artwork.definition;
	const opticalMaterial = {
		...definition,
		emissive: match(definition)
			.with(
				{
					emissive: P.select(P.nonNullable),
				},
				(emissive) => ({
					...emissive,
					bloom: {
						...emissive.bloom,
						intensity: emissive.bloom.intensity * background.bloom,
					},
				}),
			)
			.otherwise(() => undefined),
		glow: match(definition)
			.with(
				{
					glow: P.select(P.nonNullable),
				},
				(glow) => ({
					...glow,
					bloom: {
						...glow.bloom,
						intensity: glow.bloom.intensity * background.bloom,
					},
				}),
			)
			.otherwise(() => undefined),
	};
	const lease = yield* Effect.acquireRelease(
		Effect.sync(() =>
			textures.acquireMaterialFn({
				...artwork,
				definition: opticalMaterial,
			}),
		),
		(lease) => Effect.sync(lease.releaseFn),
	);
	const loaded = yield* Effect.all(
		{
			albedo: lease.textureFx,
			normal: lease.normalTextureFx ?? Effect.succeed(undefined),
			transmission: lease.transmissionTextureFx ?? Effect.succeed(undefined),
			surface: lease.surfaceTextureFx ?? Effect.succeed(undefined),
			emissive: lease.emissiveTextureFx ?? Effect.succeed(undefined),
			bloom: lease.bloomTextureFx ?? Effect.succeed(undefined),
			glow: lease.glowTextureFx ?? Effect.succeed(undefined),
			glowBloom: lease.glowBloomTextureFx ?? Effect.succeed(undefined),
		},
		{
			concurrency: "unbounded",
		},
	);
	const sprite = new Mesh(
		new PlaneGeometry(1, 1).translate(0, 0.5, 0),
		new MeshBasicNodeMaterial(),
	);
	sprite.scale.set(target.width, target.height, 1);
	sprite.position.x = target.width / 2;
	scene.add(sprite);
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => sprite.geometry.dispose()).pipe(
			Effect.ensuring(Effect.sync(() => scene.clear())),
		),
	);
	const sources = yield* Effect.acquireRelease(
		createArtworkLightSourcesFx(),
		(owner) => owner.closeFx,
	);
	const lighting = yield* Effect.acquireRelease(
		createArtworkLightingFx(sprite),
		(owner) => owner.closeFx,
	);
	const optical =
		(opticalMaterial.glow?.intensity ?? 0) > 0
			? yield* Effect.acquireRelease(createArtworkGlowFx(sprite), (owner) => owner.closeFx)
			: undefined;
	sprite.material.map = loaded.albedo;
	const color = Number.parseInt(background.illumination.color.slice(1), 16);
	const lights = yield* sources.updateFx(
		Array.from(
			{
				length: 25,
			},
			(_, index) => ({
				ownerId: "background-key",
				x: (index % 5) - 1.5,
				y: Math.floor(index / 5) - 1.5,
				radius: 2,
				color,
				intensity: background.illumination.intensity * 0.075,
				saturation: background.saturation,
				itemTint: {
					color,
					intensity: 1,
				},
			}),
		),
	);
	yield* lighting.updateFx({
		ambient: {
			color,
			intensity: background.illumination.intensity * 0.7,
		},
		local: {
			red: 0,
			green: 0,
			blue: 0,
		},
		maxBrightness: background.maxBrightness,
		saturation: background.saturation,
		material: opticalMaterial,
		emissive: loaded.emissive,
		bloom: loaded.bloom,
		surface: {
			normal: loaded.normal,
			transmission: loaded.transmission,
			surface: loaded.surface,
			lights,
			settings: {
				enabled: true,
				height: 1.25,
				view: "lit",
			},
			material: definition,
			emissive: loaded.emissive,
			ambientSaturation: background.saturation,
			owner: -1,
			origin: [
				0,
				0,
			],
			axisX: [
				1,
				0,
			],
			axisY: [
				0,
				1,
			],
		},
	});
	yield* optical?.updateFx({
		glow: opticalMaterial.glow,
		texture: loaded.glow,
		bloom: loaded.glowBloom,
		size: target.width,
	}) ?? Effect.void;
	const padding = Math.ceil(
		Math.max(
			definition.emissive?.bloom.radius ?? 0,
			(definition.glow?.bloom.radius ?? 0) +
				Math.max(
					Math.abs(definition.glow?.offset.x ?? 0),
					Math.abs(definition.glow?.offset.y ?? 0),
				) /
					100,
		),
	);
	yield* renderFx;
	try {
		renderer.setRenderTarget(target);
		renderer.autoClear = false;
		scene.background = null;
		camera.layers.set(1);
		for (let y = -padding; y <= padding; y++)
			for (let x = -padding; x <= padding; x++) {
				// Every optical mesh shares the source footprint and is translated with the scene root.
				camera.left = x * target.width;
				camera.right = (x + 1) * target.width;
				camera.bottom = y * target.height;
				camera.top = (y + 1) * target.height;
				camera.updateProjectionMatrix();
				renderer.render(scene, camera);
			}
	} finally {
		renderer.setRenderTarget(previousTarget);
		renderer.autoClear = autoClear;
	}
});

/** Prepared periodic tiles and two bounded UV poses share the Board's accepted clock. */
export const createAtmosphereBackgroundFx = Effect.fn("createAtmosphereBackgroundFx")(function* ({
	application,
	textures,
	readSamplesFn,
	enabled = true,
}: {
	readonly application: SceneApplication;
	readonly textures: Pick<TextureStore, "acquireMaterialFn">;
	readonly readSamplesFn: () => readonly AtmosphereBackgroundSample[];
	readonly enabled?: boolean;
}) {
	const scope = yield* Scope.make();
	const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
	let closed = false,
		generation = 0;
	let latest = new Set<AtmosphereBackgroundSchema.Type>();
	if (enabled) application.backgroundScene.background = new Color(0);
	const palette = new Map<
		AtmosphereBackgroundSchema.Type,
		{
			readonly key: string;
			readonly scope: Scope.Closeable;
			readonly target: RenderTarget;
			readonly poses: readonly {
				readonly mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
				readonly image: ReturnType<typeof texture>;
				readonly placement: ReturnType<typeof uniform<"vec4">>;
				readonly weight: ReturnType<typeof uniform<"float">>;
			}[];
			captures?: readonly [
				RenderTarget,
				RenderTarget,
			];
		}
	>();
	const createTargetFx = (size: number) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				// Prepared appearances and retarget snapshots must retain HDR optical energy.
				const target = new RenderTarget(size, size, {
					type: HalfFloatType,
					depthBuffer: false,
				});
				target.texture.wrapS = target.texture.wrapT = RepeatWrapping;
				target.texture.generateMipmaps = false;
				return target;
			}),
			(target) => Effect.sync(() => target.dispose()),
		);
	const prepareFn = () => {
		if (closed || !enabled) return;
		const camera = readBackgroundCameraFn({
			x: application.view.x,
			y: application.view.y,
			zoom: application.view.scale,
			width: application.screen.width,
			height: application.screen.height,
		});
		const samples = readSamplesFn();
		for (const [background, entry] of palette) {
			const poses = readBackgroundPosesFn(samples, background);
			if (!latest.has(background) && poses.length === 0) {
				runSyncFn(Scope.close(entry.scope, Exit.void));
				palette.delete(background);
				continue;
			}
			for (const [index, pose] of entry.poses.entries()) {
				const sample = poses[index];
				pose.mesh.visible = sample !== undefined;
				if (sample === undefined) continue;
				pose.image.value =
					sample.capture === undefined
						? entry.target.texture
						: (entry.captures?.[sample.capture].texture ?? entry.target.texture);
				pose.placement.value.set(
					camera.x * application.renderer.getPixelRatio(),
					camera.y * application.renderer.getPixelRatio(),
					background.scale *
						boardCellSize *
						camera.zoom *
						application.renderer.getPixelRatio(),
					sample.offset ?? 0,
				);
				pose.weight.value = sample.weight;
			}
		}
	};
	const captureFx = (samples: readonly AtmosphereBackgroundSample[]) =>
		Effect.gen(function* () {
			if (closed || !enabled) return [];
			const result: AtmosphereBackgroundSample[] = [];
			for (const [background, entry] of palette) {
				const poses = readBackgroundPosesFn(samples, background);
				const weight = poses.reduce((sum, sample) => sum + sample.weight, 0);
				if (weight === 0) continue;
				if (entry.captures === undefined)
					entry.captures = yield* Effect.all([
						createTargetFx(entry.target.width),
						createTargetFx(entry.target.width),
					]).pipe(Scope.provide(entry.scope));
				const previous = poses.find((pose) => pose.capture !== undefined)?.capture;
				const index = previous === 0 ? 1 : 0;
				const first = poses[0],
					second = poses[1];
				const firstImage = texture(
					first?.capture === undefined
						? entry.target.texture
						: entry.captures[first.capture].texture,
				);
				const secondImage = texture(
					second?.capture === undefined
						? entry.target.texture
						: entry.captures[second.capture].texture,
				);
				const material = new MeshBasicNodeMaterial({
					toneMapped: false,
				});
				material.colorNode = firstImage
					.sample(uv().sub(vec2(first?.offset ?? 0, 0)))
					.rgb.mul((first?.weight ?? 0) / weight)
					.add(
						secondImage
							.sample(uv().sub(vec2(second?.offset ?? 0, 0)))
							.rgb.mul((second?.weight ?? 0) / weight),
					);
				const quad = new QuadMesh(material),
					renderer = application.renderer;
				const target = renderer.getRenderTarget(),
					autoClear = renderer.autoClear;
				try {
					renderer.setRenderTarget(entry.captures[index]);
					renderer.autoClear = true;
					quad.render(renderer);
				} finally {
					renderer.setRenderTarget(target);
					renderer.autoClear = autoClear;
					material.dispose();
				}
				result.push({
					background,
					weight,
					offset: 0,
					capture: index,
				});
			}
			return result;
		}).pipe(Effect.uninterruptible);
	const closeFx = Effect.sync(() => {
		closed = true;
		generation++;
	}).pipe(Effect.ensuring(Scope.close(scope, Exit.void)), Effect.uninterruptible);
	return yield* Effect.gen(function* () {
		yield* Effect.acquireRelease(
			application.frames.addBeforeRenderListenerFx(prepareFn),
			(removeFn) => Effect.sync(removeFn),
		);
		yield* Effect.addFinalizer(() =>
			Array.from(palette.values()).reduce(
				(cleanupFx, entry) =>
					cleanupFx.pipe(Effect.ensuring(Scope.close(entry.scope, Exit.void))),
				Effect.void,
			),
		);
		return {
			captureFx,
			closeFx,
			prepareFx: (definitions, resolveMaterialFx, publishFx = undefined) =>
				Effect.gen(function* () {
					if (closed) return;
					if (!enabled) {
						yield* publishFx?.(Effect.void) ?? Effect.void;
						return;
					}
					// A preview admits its own frame. Standalone preparations take only the latest request.
					const ownGeneration = publishFx === undefined ? ++generation : undefined;
					const appearances = new Set(
						definitions.flatMap((definition) =>
							readAtmosphereBackgroundsFn(definition).flatMap(({ background }) =>
								background === undefined
									? []
									: [
											background,
										],
							),
						),
					);
					const incoming = new Map<
						AtmosphereBackgroundSchema.Type,
						typeof palette extends Map<unknown, infer Value> ? Value : never
					>();
					const pending: Scope.Closeable[] = [];
					let adopted = false;
					yield* Effect.gen(function* () {
						for (const background of appearances) {
							const artwork = yield* match(background)
								.with(
									{
										visible: true,
										materialUid: P.select(P.string),
									},
									(uid) => resolveMaterialFx(uid),
								)
								.otherwise(() => Effect.succeed(undefined));
							const key =
								artwork === undefined ? "none" : readArtworkMaterialKeyFn(artwork);
							if (palette.get(background)?.key === key) continue;
							const appearanceScope = yield* Scope.make();
							pending.push(appearanceScope);
							const entry = yield* Effect.gen(function* () {
								const target = yield* createTargetFx(
									artwork === undefined ? 1 : 512,
								);
								yield* Effect.scoped(
									bakeAppearanceFx(
										background,
										target,
										application,
										textures,
										artwork,
									),
								);
								const poses = [
									0,
									1,
								].map(() => {
									const image = texture(target.texture),
										placement = uniform(new Vector4()),
										weight = uniform(0);
									const material = new MeshBasicNodeMaterial({
										transparent: true,
										depthWrite: false,
										depthTest: false,
										blending: AdditiveBlending,
										toneMapped: false,
									});
									const repeat = screenCoordinate.xy
										.sub(placement.xy)
										.div(placement.z)
										.sub(vec2(placement.w, 0));
									material.colorNode = image
										.sample(vec2(repeat.x, repeat.y))
										.rgb.mul(weight);
									material.vertexNode = vec4(positionLocal.xy, 1, 1);
									const mesh = new Mesh(new PlaneGeometry(2, 2), material);
									mesh.frustumCulled = false;
									mesh.visible = false;
									return {
										mesh,
										image,
										placement,
										weight,
									};
								});
								yield* Effect.addFinalizer(() =>
									poses.reduce(
										(cleanupFx, pose) =>
											cleanupFx.pipe(
												Effect.ensuring(
													Effect.sync(() => pose.mesh.removeFromParent()),
												),
												Effect.ensuring(
													Effect.sync(() => pose.mesh.geometry.dispose()),
												),
												Effect.ensuring(
													Effect.sync(() => pose.mesh.material.dispose()),
												),
											),
										Effect.void,
									),
								);
								return {
									key,
									scope: appearanceScope,
									target,
									poses,
								};
							}).pipe(Scope.provide(appearanceScope));
							incoming.set(background, entry);
						}
						const publishPaletteFx = Effect.sync(() => {
							if (closed || adopted) return;
							if (ownGeneration !== undefined && generation !== ownGeneration) return;
							latest = appearances;
							for (const [background, entry] of incoming) {
								const previous = palette.get(background);
								if (previous !== undefined)
									runSyncFn(Scope.close(previous.scope, Exit.void));
								palette.set(background, entry);
								for (const pose of entry.poses)
									application.backgroundScene.add(pose.mesh);
							}
							adopted = true;
						});
						yield* publishFx === undefined
							? publishPaletteFx.pipe(
									Effect.andThen(application.frames.invalidateFx),
									Effect.uninterruptible,
								)
							: publishFx(publishPaletteFx);
					}).pipe(
						Effect.ensuring(
							Effect.suspend(() =>
								adopted
									? Effect.void
									: pending.reduce(
											(cleanupFx, pendingScope) =>
												cleanupFx.pipe(
													Effect.ensuring(
														Scope.close(pendingScope, Exit.void),
													),
												),
											Effect.void,
										),
							),
						),
					);
				}).pipe(
					Effect.forkIn(scope),
					Effect.flatMap((fiber) =>
						Fiber.join(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber))),
					),
				),
		} satisfies createAtmosphereBackgroundFx.Owner;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
