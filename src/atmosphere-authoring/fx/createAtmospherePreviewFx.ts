import { Effect, Exit, Fiber, Scope } from "effect";
import { Container, Graphics, MeshPlane, RenderLayer, Sprite, Texture } from "pixi.js";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { createBoardAtmosphereOverlayFx } from "~/game-scene/fx/createBoardAtmosphereOverlayFx";
import { drawMaskFx } from "~/game-scene/fx/drawMaskFx";
import { drawSurfaceFx } from "~/game-scene/fx/drawSurfaceFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { readScenePaletteFx } from "~/tile-rendering/fx/readScenePaletteFx";
import { updateArtworkEffectFx } from "~/tile-rendering/fx/updateArtworkEffectFx";
import { updateArtworkShadowFx } from "~/tile-rendering/fx/updateArtworkShadowFx";
import { readArtworkLayoutFn } from "~/tile-rendering/fn/readArtworkLayoutFn";
import type { ArtworkShadowVisual } from "~/tile-rendering/type/ArtworkShadowVisual";

export namespace createAtmospherePreviewFx {
	export interface Frame {
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly time: number;
		readonly items: readonly (TileActorVisual | undefined)[];
	}
	export interface Runtime {
		readonly updateFx: (frame: Frame) => Effect.Effect<void, unknown>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** A static Board composition owns no gameplay clock, interaction, Runtime or persistence. */
export const createAtmospherePreviewFx = Effect.fn("createAtmospherePreviewFx")(function* ({
	host,
	reportFailureFn,
}: {
	readonly host: HTMLElement;
	readonly reportFailureFn: (cause: unknown) => void;
}) {
	const scope = yield* Scope.make();
	let closed = false;
	let generation = 0;
	const closeFx = Effect.sync(() => {
		closed = true;
		generation++;
	}).pipe(Effect.ensuring(Scope.close(scope, Exit.void)), Effect.uninterruptible);
	return yield* Effect.gen(function* () {
		const application = yield* Effect.acquireRelease(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: reportFailureFn,
			}),
			(owner) => owner.closeFx,
			{
				interruptible: true,
			},
		);
		const textures = yield* Effect.acquireRelease(createTextureStoreFx(0), (store) =>
			store.closeFx.pipe(Effect.orDie),
		);
		const palette = yield* readScenePaletteFx(host);
		const layout = readMainLayoutFn({
			boardWidth: 6,
			boardHeight: 4,
		});
		const root = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Container({
						eventMode: "none",
					}),
			),
			(container) =>
				Effect.sync(() =>
					container.destroy({
						children: true,
					}),
				),
		);
		const cells = [
			new Graphics(),
			new Graphics(),
		] as const;
		const grid = new Graphics();
		const mask = new Graphics();
		const shadows = new RenderLayer();
		const shadowLayer = new Container({
			eventMode: "none",
		});
		shadowLayer.addChild(shadows);
		const artwork = new Container({
			eventMode: "none",
		});
		const multiply = new Container({
			eventMode: "none",
		});
		const atmosphere = new Container({
			eventMode: "none",
		});
		const screen = new Container({
			eventMode: "none",
		});
		const effects = {
			multiply: new RenderLayer(),
			screen: new RenderLayer(),
		};
		multiply.addChild(effects.multiply);
		screen.addChild(effects.screen);
		root.addChild(...cells, grid, mask, shadowLayer, artwork, multiply, atmosphere, screen);
		for (const layer of [
			...cells,
			grid,
			shadowLayer,
			artwork,
			multiply,
			screen,
		])
			layer.mask = mask;
		application.stage.addChild(root);
		yield* drawMaskFx({
			graphics: mask,
			surface: layout,
		});
		yield* drawSurfaceFx({
			graphics: grid,
			slotGraphics: cells,
			surface: layout,
			showGridLines: false,
			lineColor: palette.line,
			slotColors: [
				palette.gridA,
				palette.gridB,
			],
			surfaceColor: palette.surface,
		});
		const overlay = yield* Effect.acquireRelease(
			createBoardAtmosphereOverlayFx({
				application,
				container: atmosphere,
				readLayoutFn: () => layout,
			}),
			(owner) => owner.closeFx,
		);
		const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
		const fitFx = Effect.gen(function* () {
			const { width, height } = application.app.screen;
			const scale = Math.min(width / layout.width, height / layout.height);
			application.stage.scale.set(scale);
			application.stage.position.set(
				(width - layout.width * scale) / 2,
				(height - layout.height * scale) / 2,
			);
			yield* application.frames.invalidateFx;
		});
		yield* application.addResizeListenerFx(() => runSyncFn(fitFx));
		yield* fitFx;
		let facesScope: Scope.Closeable | undefined;
		yield* Effect.addFinalizer(() =>
			Effect.suspend(() =>
				facesScope === undefined ? Effect.void : Scope.close(facesScope, Exit.void),
			),
		);
		// Stop drawing before face leases, overlay targets and the renderer retire.
		yield* Effect.addFinalizer(() => application.frames.closeFx);

		const createFaceFx = (
			item: TileActorVisual,
			index: number,
			lighting: ArtworkShadowVisual["shadowLighting"],
		) =>
			Effect.gen(function* () {
				const primaryLease = yield* Effect.acquireRelease(
					Effect.sync(() =>
						textures.acquireFn(item.sourceUrl, {
							shadow: true,
						}),
					),
					(lease) => Effect.sync(lease.releaseFn),
				);
				const compositeUrl = item.compositeUrl;
				const effect = item.effect;
				const compositeLease =
					compositeUrl === undefined
						? undefined
						: yield* Effect.acquireRelease(
								Effect.sync(() =>
									textures.acquireFn(compositeUrl, {
										shadow: true,
									}),
								),
								(lease) => Effect.sync(lease.releaseFn),
							);
				const effectLease =
					effect === undefined
						? undefined
						: yield* Effect.acquireRelease(
								Effect.sync(() => textures.acquireFn(effect.sourceUrl)),
								(lease) => Effect.sync(lease.releaseFn),
							);
				const loaded = yield* Effect.all(
					[
						primaryLease.textureFx,
						primaryLease.shadowTextureFx ?? Effect.succeed(Texture.EMPTY),
						compositeLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
						compositeLease?.shadowTextureFx ?? Effect.succeed(Texture.EMPTY),
						effectLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
					],
					{
						concurrency: "unbounded",
					},
				);
				const container = new Container({
					eventMode: "none",
				});
				const shadowContainer = new Container({
					eventMode: "none",
				});
				const primary = new Sprite(loaded[0]);
				const composite = new Sprite(loaded[2]);
				const meshes = [
					loaded[1],
					loaded[3],
					loaded[1],
					loaded[3],
				].map((texture) => {
					const mesh = new MeshPlane({
						texture,
						verticesX: 2,
						verticesY: 8,
					});
					mesh.autoResize = false;
					mesh.eventMode = "none";
					return mesh;
				});
				const [primaryShadow, compositeShadow, primaryNightShadow, compositeNightShadow] =
					meshes;
				const geometries = meshes.map((mesh) => mesh.geometry);
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						container.destroy({
							children: true,
						});
						for (const geometry of geometries) geometry.destroy(true);
					}),
				);
				const bounds = readArtworkLayoutFn(
					layout.cellSize,
					item.artworkScale,
					item.compositeUrl !== undefined,
				);
				primary.position.set(bounds.inset, bounds.inset);
				composite.position.set(bounds.secondaryInset, bounds.secondaryInset);
				primary.width = primary.height = composite.width = composite.height = bounds.size;
				composite.visible =
					compositeShadow.visible =
					compositeNightShadow.visible =
						item.compositeUrl !== undefined;
				shadowContainer.addChild(...meshes);
				container.addChild(shadowContainer, primary, composite);
				const effectSprite = item.effect === undefined ? undefined : new Sprite(loaded[4]);
				if (item.effect !== undefined && effectSprite !== undefined) {
					const sprite = effectSprite;
					container.addChild(sprite);
					yield* updateArtworkEffectFx({
						effect: item.effect,
						size: layout.cellSize,
						sprite,
					});
				}
				const face: ArtworkShadowVisual = {
					shadowContainer,
					primaryShadow,
					compositeShadow,
					primaryNightShadow,
					compositeNightShadow,
					size: layout.cellSize,
					shadowLift: 0,
					shadowLighting: lighting,
					artworkLayout: bounds,
				};
				yield* updateArtworkShadowFx(face);
				container.position.set(
					(1 + (index % 3) * 2) * layout.cellSize,
					(1 + Math.floor(index / 3)) * layout.cellSize,
				);
				return {
					container,
					meshes,
					effectSprite,
					blend: item.effect?.blend,
				};
			});

		const updateFx = (frame: createAtmospherePreviewFx.Frame) =>
			Effect.gen(function* () {
				if (closed) return;
				const ownGeneration = ++generation;
				const incoming = yield* Scope.make();
				let adopted = false;
				yield* Effect.gen(function* () {
					const lighting = readAtmosphereLightingFn(frame.lighting, frame.time);
					const faces = yield* Effect.forEach(frame.items, (item, index) =>
						item === undefined
							? Effect.succeed(undefined)
							: createFaceFx(item, index, lighting.shadows),
					).pipe(Scope.provide(incoming));
					if (closed || ownGeneration !== generation) return;
					yield* Effect.gen(function* () {
						const previous = facesScope;
						facesScope = incoming;
						adopted = true;
						if (previous !== undefined) yield* Scope.close(previous, Exit.void);
						for (const face of faces) {
							if (face === undefined) continue;
							artwork.addChild(face.container);
							shadows.attach(...face.meshes);
							if (face.effectSprite !== undefined && face.blend !== undefined)
								effects[face.blend].attach(face.effectSprite);
						}
						cells[0].tint = lighting.board?.a ?? palette.gridA;
						cells[1].tint = lighting.board?.b ?? palette.gridB;
						yield* overlay.setLightingFx(lighting);
						yield* application.frames.invalidateFx;
					}).pipe(Effect.uninterruptible);
				}).pipe(
					Effect.ensuring(
						Effect.suspend(() =>
							adopted ? Effect.void : Scope.close(incoming, Exit.void),
						),
					),
				);
			});
		return {
			updateFx: (frame) =>
				Effect.gen(function* () {
					const fiber = yield* Effect.forkIn(updateFx(frame), scope);
					yield* Fiber.join(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber)));
				}),
			closeFx,
		} satisfies createAtmospherePreviewFx.Runtime;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
