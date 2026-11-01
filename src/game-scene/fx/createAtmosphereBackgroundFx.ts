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
		readonly closeFx: Effect.Effect<void>;
	}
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
	const lease = yield* Effect.acquireRelease(
		Effect.sync(() =>
			textures.acquireMaterialFn(material, {
				shadow: false,
			}),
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
	const lighting = yield* Effect.acquireRelease(
		createArtworkLightingFx(sprite),
		(owner) => owner.closeFx,
	);
	const optical = yield* Effect.acquireRelease(
		createArtworkGlowFx(sprite),
		(owner) => owner.closeFx,
	);
	const sources = yield* Effect.acquireRelease(
		createArtworkLightSourcesFx(),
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
		material: material.definition,
		emissive,
		bloom,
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
		glow: material.definition.glow,
		texture: glow,
		bloom: glowBloom,
		size: target.width,
		maxBrightness: background.maxBrightness,
	});
	const definition = material.definition;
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
	const palette = new Map<
		AtmosphereBackgroundSchema.Type,
		{
			readonly sprite: TilingSprite;
			readonly scope: Scope.Closeable;
			readonly key: string;
		}
	>();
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
			const weights = new Map<AtmosphereBackgroundSchema.Type, number>();
			for (const { background, weight } of readSamplesFn())
				if (background !== undefined)
					weights.set(background, (weights.get(background) ?? 0) + weight);
			for (const [background, entry] of palette) {
				if (!latest.has(background) && !weights.has(background)) {
					runSyncFn(Scope.close(entry.scope, Exit.void));
					palette.delete(background);
					continue;
				}
				const sprite = entry.sprite;
				sprite.alpha = weights.get(background) ?? 0;
				sprite.visible = sprite.alpha > 0;
				sprite.width = width;
				sprite.height = height;
				const tileWidth = 512 * background.scale * pose.zoom;
				sprite.tileScale.set(tileWidth / sprite.texture.width);
				sprite.tilePosition.set(pose.x, pose.y);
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
				const incoming = new Map<
					AtmosphereBackgroundSchema.Type,
					{
						readonly sprite: TilingSprite;
						readonly scope: Scope.Closeable;
						readonly key: string;
					}
				>();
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
						const sprite = yield* Effect.gen(function* () {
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
							return yield* Effect.acquireRelease(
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
						}).pipe(Scope.provide(appearanceScope));
						incoming.set(background, {
							sprite,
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
							root.addChild(entry.sprite);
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
