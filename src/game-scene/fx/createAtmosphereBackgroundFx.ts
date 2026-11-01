import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { Effect, Exit, Fiber, Scope } from "effect";
import { Container, Matrix, RenderTexture, Sprite, Texture, TilingSprite } from "pixi.js";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { readBackgroundCameraFn } from "~/game-scene/fn/readBackgroundCameraFn";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import { createArtworkGlowFx } from "~/tile-rendering/fx/createArtworkGlowFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";

export namespace createAtmosphereBackgroundFx {
	export interface Owner {
		readonly prepareFx: (
			definitions: readonly AtmosphereLightingSchema.Type[],
			resolveMaterialFx: (uid: string) => Effect.Effect<ArtworkMaterial, unknown>,
		) => Effect.Effect<void, unknown>;
		readonly captureFx: (
			samples: readonly AtmosphereBackgroundSample[],
		) => Effect.Effect<readonly AtmosphereBackgroundSample[]>;
		readonly closeFx: Effect.Effect<void>;
	}
}

interface Appearance {
	readonly sprite: TilingSprite;
	readonly ghost: TilingSprite;
	readonly texture: RenderTexture;
	captures?: readonly [
		RenderTexture,
		RenderTexture,
	];
	readonly scope: Scope.Closeable;
	readonly key: string;
}

/** Bakes a complete opaque appearance with the shared Material pipeline, wrapping its optical halos too. */
const bakeAppearanceFx = Effect.fnUntraced(function* (
	background: AtmosphereBackgroundSchema.Type,
	target: RenderTexture,
	application: PixiApplicationOwner,
	textures: TextureStore,
	material: ArtworkMaterial | undefined,
) {
	const color = new Sprite({
		texture: Texture.WHITE,
		tint: background.visible ? (background.color ?? "#000000") : "#000000",
	});
	color.width = color.height = target.width;
	yield* Effect.addFinalizer(() => Effect.sync(() => color.destroy()));
	application.app.renderer.render({
		container: color,
		target,
		clear: true,
	});
	if (!background.visible || material === undefined) return;
	// Only halo energy changes. The existing lease still owns map/radius convolution identity.
	const definition = material.definition;
	const opticalMaterial = {
		...definition,
		emissive:
			definition.emissive === undefined
				? undefined
				: {
						...definition.emissive,
						bloom: {
							...definition.emissive.bloom,
							intensity: definition.emissive.bloom.intensity * background.bloom,
						},
					},
		glow:
			definition.glow === undefined
				? undefined
				: {
						...definition.glow,
						bloom: {
							...definition.glow.bloom,
							intensity: definition.glow.bloom.intensity * background.bloom,
						},
					},
	};
	const lease = yield* Effect.acquireRelease(
		Effect.sync(() =>
			textures.acquireMaterialFn(
				{
					...material,
					definition: opticalMaterial,
				},
				{
					shadow: false,
				},
			),
		),
		(lease) => Effect.sync(lease.releaseFn),
	);
	const [albedo, normal, surface, emissive, bloom, glow, glowBloom] = yield* Effect.all([
		lease.textureFx,
		lease.normalTextureFx ?? Effect.succeed(Texture.EMPTY),
		lease.surfaceTextureFx ?? Effect.succeed(Texture.WHITE),
		lease.emissiveTextureFx ?? Effect.succeed(undefined),
		lease.bloomTextureFx ?? Effect.succeed(undefined),
		lease.glowTextureFx ?? Effect.succeed(undefined),
		lease.glowBloomTextureFx ?? Effect.succeed(undefined),
	]);
	const root = yield* Effect.acquireRelease(
		Effect.sync(
			() =>
				new Container({
					eventMode: "none",
				}),
		),
		(root) =>
			Effect.sync(() =>
				root.destroy({
					children: true,
				}),
			),
	);
	const sprite = new Sprite({
		texture: albedo,
		eventMode: "none",
	});
	root.addChild(sprite);
	sprite.width = target.width;
	sprite.height = target.height;
	const sources = yield* Effect.acquireRelease(
		createArtworkLightSourcesFx(),
		(owner) => owner.closeFx,
	);
	const lighting = yield* Effect.acquireRelease(
		createArtworkLightingFx(sprite),
		(owner) => owner.closeFx,
	);
	const optical = yield* Effect.acquireRelease(
		createArtworkGlowFx(sprite),
		(owner) => owner.closeFx,
	);
	const colorValue = Number.parseInt(background.illumination.color.slice(1), 16);

	// A finite lattice with compact falloff is periodic at both tile borders; one point light would introduce a seam.
	const lights = yield* sources.updateFx(
		Array.from(
			{
				length: 25,
			},
			(_, index) => ({
				id: `background-key:${index}`,
				ownerId: "background-key",
				x: (index % 5) - 1.5,
				y: Math.floor(index / 5) - 1.5,
				radius: 2,
				color: colorValue,
				intensity: background.illumination.intensity * 0.075,
				saturation: background.saturation,
				itemTint: {
					color: colorValue,
					intensity: 1,
				},
			}),
		),
	);

	yield* lighting.updateFx({
		ambient: {
			color: colorValue,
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
		emissive,
		bloom: background.bloom === 0 ? undefined : bloom,
		surface: {
			normal,
			surface,
			lights,
			settings: {
				enabled: true,
				height: 1.25,
				view: "lit",
			},
			material: material.definition,
			emissive,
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
	yield* optical.updateFx({
		glow: opticalMaterial.glow,
		texture: glow,
		bloom: background.bloom === 0 ? undefined : glowBloom,
		size: target.width,
		maxBrightness: background.maxBrightness,
	});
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
	// Only the central tile survives; neighboring copies contribute their wrapped emission/Glow tails.
	root.position.set(0, 0);
	application.app.renderer.render({
		container: root,
		target,
		clear: false,
	});
	for (let y = -padding; y <= padding; y++)
		for (let x = -padding; x <= padding; x++) {
			if (x === 0 && y === 0) continue;
			root.position.set(x * target.width, y * target.height);
			application.app.renderer.render({
				container: root,
				target,
				clear: false,
			});
		}
});

/** Finite immutable appearance palette; retargets change weights, never allocate historical layers. */
export const createAtmosphereBackgroundFx = Effect.fn("createAtmosphereBackgroundFx")(function* ({
	application,
	textures,
	readSamplesFn,
	enabled = true,
}: {
	readonly application: PixiApplicationOwner;
	readonly textures: TextureStore;
	readonly readSamplesFn: () => readonly AtmosphereBackgroundSample[];
	readonly enabled?: boolean;
}) {
	const scope = yield* Scope.make();
	let closed = false;
	let generation = 0;
	let latest = new Set<AtmosphereBackgroundSchema.Type>();
	const palette = new Map<AtmosphereBackgroundSchema.Type, Appearance>();
	const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
	const root = new Container({
		label: "AtmosphereBackground",
		eventMode: "none",
	});
	root.visible = enabled;
	const black = new Sprite({
		texture: Texture.WHITE,
		tint: 0,
		eventMode: "none",
	});
	root.addChild(black);
	application.stage.addChildAt(root, 0);
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			generation++;
		}).pipe(
			Effect.ensuring(Scope.close(scope, Exit.void)),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	const closeFx = closeExitFx.pipe(
		Effect.flatMap((exit) => exit),
		Effect.uninterruptible,
	);
	return yield* Effect.gen(function* () {
		yield* Effect.addFinalizer(() =>
			Effect.sync(() =>
				root.destroy({
					children: true,
				}),
			),
		);
		yield* Effect.addFinalizer(() =>
			Effect.forEach(palette.values(), (entry) => Scope.close(entry.scope, Exit.void), {
				discard: true,
			}),
		);

		const captureScene = yield* Effect.acquireRelease(
			Effect.sync(() => new Container()),
			(scene) =>
				Effect.sync(() =>
					scene.destroy({
						children: true,
					}),
				),
		);
		const captureSprites = [
			new TilingSprite({
				texture: Texture.EMPTY,
				blendMode: "add",
			}),
			new TilingSprite({
				texture: Texture.EMPTY,
				blendMode: "add",
			}),
		];
		captureScene.addChild(...captureSprites);
		const captureFx = (samples: readonly AtmosphereBackgroundSample[]) =>
			Effect.gen(function* () {
				if (closed || !enabled) return [];
				const result: AtmosphereBackgroundSample[] = [];
				for (const [background, entry] of palette) {
					const poses = samples.filter(
						(sample) => sample.background === background && sample.weight > 0,
					);
					const weight = poses.reduce((sum, sample) => sum + sample.weight, 0);
					if (weight === 0) continue;
					if (entry.captures === undefined) {
						const acquireFx = Effect.acquireRelease(
							Effect.sync(() =>
								RenderTexture.create({
									width: entry.texture.width,
									height: entry.texture.height,
								}),
							),
							(target) => Effect.sync(() => target.destroy(true)),
						);
						entry.captures = yield* Effect.all([
							acquireFx,
							acquireFx,
						]).pipe(Scope.provide(entry.scope));
						yield* Scope.addFinalizer(
							entry.scope,
							Effect.sync(() => {
								entry.sprite.texture = entry.ghost.texture = Texture.EMPTY;
							}),
						);
					}
					// Several assignments can capture the same displayed poses before the next Motion frame.
					const sourceIndex = poses.find(({ capture }) => capture !== undefined)?.capture;
					const index = sourceIndex === 0 ? 1 : 0;
					const target = entry.captures[index];
					for (const [i, sprite] of captureSprites.entries()) {
						const pose = poses[i];
						sprite.texture =
							pose?.capture === undefined
								? entry.texture
								: (entry.captures?.[pose.capture] ?? entry.texture);
						sprite.width = sprite.height = target.width;
						sprite.tileScale.set(target.width / sprite.texture.width);
						sprite.tilePosition.set((pose?.offset ?? 0) * target.width, 0);
						sprite.alpha = (pose?.weight ?? 0) / weight;
					}
					try {
						application.app.renderer.render({
							container: captureScene,
							target,
							clear: true,
							clearColor: [
								0,
								0,
								0,
								0,
							],
						});
					} finally {
						for (const sprite of captureSprites) sprite.texture = Texture.EMPTY;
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
		const inverse = new Matrix();
		const prepareFn = () => {
			if (closed) return;
			const { width, height } = application.app.screen;
			application.stage.updateLocalTransform();
			const camera = application.stage.localTransform;
			root.setFromMatrix(inverse.copyFrom(camera).invert());
			const pose = readBackgroundCameraFn({
				x: camera.tx,
				y: camera.ty,
				zoom: Math.hypot(camera.a, camera.b),
				width,
				height,
			});
			black.width = width;
			black.height = height;
			const weights = new Map<
				AtmosphereBackgroundSchema.Type,
				Map<
					string,
					{
						offset: number;
						capture?: 0 | 1;
						weight: number;
					}
				>
			>();
			for (const { background, weight, offset = 0, capture } of readSamplesFn()) {
				if (background === undefined || weight <= 0) continue;
				const poses =
					weights.get(background) ??
					new Map<
						string,
						{
							offset: number;
							capture?: 0 | 1;
							weight: number;
						}
					>();
				const key = `${capture ?? "base"}:${offset}`;
				poses.set(key, {
					offset,
					capture,
					weight: (poses.get(key)?.weight ?? 0) + weight,
				});
				weights.set(background, poses);
			}
			for (const [background, entry] of palette) {
				if (!latest.has(background) && !weights.has(background)) {
					runSyncFn(Scope.close(entry.scope, Exit.void));
					palette.delete(background);
					continue;
				}
				const poses = [
					...(weights.get(background)?.values() ?? []),
				];
				// One captured source and one prepared target, independent of the number of assignments.
				for (const [index, sprite] of [
					entry.sprite,
					entry.ghost,
				].entries()) {
					const { offset, weight, capture } = poses[index] ?? {
						offset: 0,
						weight: 0,
					};
					sprite.texture =
						capture === undefined
							? entry.texture
							: (entry.captures?.[capture] ?? entry.texture);
					sprite.alpha = weight;
					sprite.visible = weight > 0;
					sprite.width = width;
					sprite.height = height;
					const tileWidth = 512 * background.scale * pose.zoom;
					sprite.tileScale.set(tileWidth / sprite.texture.width);
					sprite.tilePosition.set(pose.x + offset * tileWidth, pose.y);
				}
			}
		};
		yield* Effect.acquireRelease(
			application.frames.addBeforeRenderListenerFx(prepareFn),
			(removeFn) => Effect.sync(removeFn),
		);
		const prepareFx = (
			definitions: readonly AtmosphereLightingSchema.Type[],
			resolveMaterialFx: (uid: string) => Effect.Effect<ArtworkMaterial, unknown>,
		) =>
			Effect.gen(function* () {
				if (closed) return;
				const ownGeneration = ++generation;
				const incoming = new Map<AtmosphereBackgroundSchema.Type, Appearance>();
				const pendingScopes: Scope.Closeable[] = [];
				let adopted = false;
				yield* Effect.gen(function* () {
					const appearances = new Set(
						definitions.flatMap((lighting) =>
							readAtmosphereBackgroundsFn(lighting).flatMap(({ background }) =>
								background === undefined
									? []
									: [
											background,
										],
							),
						),
					);
					for (const background of appearances) {
						const material =
							!background.visible || background.materialUid === undefined
								? undefined
								: yield* resolveMaterialFx(background.materialUid);
						const key = JSON.stringify([
							material?.definition,
							...(
								[
									"albedo",
									"normal",
									"roughness",
									"metallic",
									"specular",
									"emissive",
									"glow",
								] as const
							).map((channel) => {
								const url = material?.[channel];
								return url === undefined ? undefined : readMediaUrlKeyFn(url);
							}),
						]);
						if (palette.get(background)?.key === key) continue;
						const appearanceScope = yield* Scope.make();
						pendingScopes.push(appearanceScope);
						const prepared = yield* Effect.gen(function* () {
							const size =
								background.materialUid === undefined || !background.visible
									? 1
									: 512;
							const texture = yield* Effect.acquireRelease(
								Effect.sync(() =>
									RenderTexture.create({
										width: size,
										height: size,
									}),
								),
								(texture) => Effect.sync(() => texture.destroy(true)),
							);
							yield* Effect.scoped(
								bakeAppearanceFx(
									background,
									texture,
									application,
									textures,
									material,
								),
							);
							const sprite = yield* Effect.acquireRelease(
								Effect.sync(
									() =>
										new TilingSprite({
											texture,
											eventMode: "none",
											blendMode: "add",
											label: "BackgroundAppearance",
										}),
								),
								(sprite) => Effect.sync(() => sprite.destroy()),
							);
							return {
								sprite,
								texture,
							};
						}).pipe(Scope.provide(appearanceScope));
						const { sprite } = prepared;
						const ghost = yield* Effect.acquireRelease(
							Effect.sync(
								() =>
									new TilingSprite({
										texture: sprite.texture,
										eventMode: "none",
										blendMode: "add",
										label: "BackgroundHandoff",
									}),
							),
							(ghost) => Effect.sync(() => ghost.destroy()),
						).pipe(Scope.provide(appearanceScope));
						incoming.set(background, {
							...prepared,
							sprite,
							ghost,
							scope: appearanceScope,
							key,
						});
					}
					if (closed || generation !== ownGeneration) return;
					yield* Effect.sync(() => {
						latest = appearances;
						for (const [background, entry] of incoming) {
							const previous = palette.get(background);
							if (previous !== undefined)
								runSyncFn(Scope.close(previous.scope, Exit.void));
							palette.set(background, entry);
							root.addChild(entry.sprite, entry.ghost);
						}
						adopted = true;
					}).pipe(
						Effect.andThen(application.frames.invalidateFx),
						Effect.uninterruptible,
					);
				}).pipe(
					Effect.ensuring(
						Effect.suspend(() =>
							adopted
								? Effect.void
								: Effect.forEach(
										pendingScopes,
										(scope) => Scope.close(scope, Exit.void),
										{
											discard: true,
										},
									),
						),
					),
				);
			});
		return {
			captureFx,
			prepareFx: (definitions, resolveMaterialFx) =>
				Effect.gen(function* () {
					const fiber = yield* Effect.forkIn(
						prepareFx(definitions, resolveMaterialFx),
						scope,
					);
					yield* Fiber.join(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber)));
				}),
			closeFx,
		} satisfies createAtmosphereBackgroundFx.Owner;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
