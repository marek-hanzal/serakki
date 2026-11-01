import { Effect, Exit, Fiber, Scope, Semaphore } from "effect";
import { Container, Graphics, RenderLayer } from "pixi.js";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { PointLight } from "~/lighting/type/PointLight";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import { createBoardOcclusionFx } from "~/game-scene/fx/createBoardOcclusionFx";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { drawMaskFx } from "~/game-scene/fx/drawMaskFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import { createAnimationDriverFx } from "~/tile-rendering/fx/createAnimationDriverFx";
import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { readScenePaletteFx } from "~/tile-rendering/fx/readScenePaletteFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";

export namespace createAtmospherePreviewFx {
	export interface Frame {
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly time: number;
		readonly items: readonly (TileActorVisual | undefined)[];
		readonly lights?: readonly PointLight[];
		readonly backgroundMaterials?: readonly ArtworkMaterial[];
	}
	export interface Runtime {
		readonly updateFx: (frame: Frame) => Effect.Effect<void, unknown>;
		readonly renderToCanvasFx: (
			frame: Frame,
			target: HTMLCanvasElement,
		) => Effect.Effect<void, unknown>;
		readonly closeFx: Effect.Effect<void>;
		readonly setCameraFx: (camera: {
			readonly x: number;
			readonly y: number;
			readonly zoom: number;
		}) => Effect.Effect<void>;
	}
}

const minimumItemSpan = 1.35;

/** Fits the authored silhouette and its material halos without changing physical Board geometry. */
const readItemPreviewSpanFn = (items: createAtmospherePreviewFx.Frame["items"]) => {
	let span = minimumItemSpan;
	for (const item of items) {
		if (item === undefined) continue;
		const radius = item.material.definition.emissive?.bloom.radius ?? 0;
		span = Math.max(span, item.artworkScale * (1 + 2 * radius));
		const glow = item.material.definition.glow;
		if (glow === undefined || glow.intensity === 0) continue;
		const spread = glow.bloom.intensity > 0 ? glow.bloom.radius : 0;
		span = Math.max(
			span,
			item.artworkScale * (1 + 2 * spread) +
				(2 * Math.max(Math.abs(glow.offset.x), Math.abs(glow.offset.y))) / 100,
		);
	}
	return span;
};

/** A static Board composition owns no gameplay clock, interaction, Runtime or persistence. */
export const createAtmospherePreviewFx = Effect.fn("createAtmospherePreviewFx")(function* ({
	host,
	reportFailureFn,
	layout: composition = "board",
	transparent = false,
}: {
	readonly host: HTMLElement;
	readonly reportFailureFn: (cause: unknown) => void;
	readonly layout?: "board" | "item";
	/** Thumbnail copies keep only material pixels, without ground or contact shadows. */
	readonly transparent?: boolean;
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
		const sources = yield* Effect.acquireRelease(
			createArtworkLightSourcesFx(),
			(owner) => owner.closeFx,
		);
		const driver = yield* Effect.acquireRelease(
			createAnimationDriverFx().pipe(
				Effect.provideService(DemandFrameLoop, application.frames),
			),
			(owner) => owner.closeFx,
		);
		const palette = yield* readScenePaletteFx(host);
		const layout = readMainLayoutFn({
			boardWidth: composition === "item" ? 3 : 6,
			boardHeight: composition === "item" ? 3 : 4,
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
		const lightingContainer = new Container({
			eventMode: "none",
		});
		const artwork = new Container({
			eventMode: "none",
		});
		const mask = new Graphics();
		const occlusionLayer = new RenderLayer();
		lightingContainer.visible = !transparent;
		occlusionLayer.visible = !transparent;
		const foregroundLayer = yield* Effect.acquireRelease(
			Effect.sync(() => new RenderLayer()),
			(layer) => Effect.sync(() => layer.destroy()),
		);
		const glowLayer = yield* Effect.acquireRelease(
			Effect.sync(() => new RenderLayer()),
			(layer) => Effect.sync(() => layer.destroy()),
		);
		root.addChild(lightingContainer, mask, occlusionLayer, artwork);
		for (const layer of [
			lightingContainer,
			occlusionLayer,
			artwork,
		])
			layer.mask = mask;
		// The small ground sample is not a Glow silhouette; framing includes the shifted layer.
		application.stage.addChild(root, glowLayer, foregroundLayer);
		const geometry: SpaceGeometry = {
			width: layout.columns,
			height: layout.rows,
			mask:
				composition === "board"
					? [
							{
								x: 3,
								y: 2,
							},
						]
					: [],
		};
		yield* drawMaskFx({
			graphics: mask,
			surface: layout,
			geometry,
		});
		const store = yield* Effect.acquireRelease(
			createMainActorStoreFx(),
			(owner) => owner.closeFx,
		);
		let environment: AtmosphereEnvironment = {};
		let lights: readonly PointLight[] = [];
		let backgroundOwner: createAtmosphereBackgroundFx.Owner | undefined;
		const lighting = yield* Effect.acquireRelease(
			createBoardLightingFx({
				captureBackgroundFx: (samples) =>
					backgroundOwner?.captureFx(samples) ?? Effect.succeed([]),
				time: 0,
				readEnvironmentFn: () => environment,
				readAdditionalSourcesFn: () => lights,
				application,
				surface: {
					lightingContainer,
					bloomContainer: root,
					readLayoutFn: () => layout,
				},
				surfaceLighting: {
					sources,
					readSettingsFn: () => ({
						enabled: true,
						height: 1.25,
						view: "lit",
					}),
				},
			}).pipe(
				Effect.provideService(MainActorStore, store),
				Effect.provideService(AnimationDriver, driver),
			),
			(owner) => owner.closeFx,
		);
		const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
		yield* Effect.acquireRelease(
			createBoardOcclusionFx({
				application,
				readLayoutFn: () => layout,
				readGeometryFn: () => geometry,
				readColorFn: () => lighting.readFn().boardOcclusionColor,
				enabled: !transparent && composition === "board",
			}),
			(owner) => owner.closeFx,
		);
		const background = yield* Effect.acquireRelease(
			createAtmosphereBackgroundFx({
				application,
				textures,
				enabled: !transparent,
				readSamplesFn: lighting.readBackgroundFn,
			}),
			(owner) => owner.closeFx,
		);
		backgroundOwner = background;
		let itemSpan = minimumItemSpan;
		let camera = {
			x: 0,
			y: 0,
			zoom: 1,
		};
		const fitFx = Effect.gen(function* () {
			const { width, height } = application.app.screen;
			const scale =
				composition === "item"
					? Math.min(width, height) / (layout.cellSize * itemSpan)
					: Math.min(width / layout.width, height / layout.height) * 0.72 * camera.zoom;
			application.stage.scale.set(scale);
			application.stage.position.set(
				(width - layout.width * scale) / 2 + camera.x,
				(height - layout.height * scale) / 2 + camera.y,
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
		// Stop drawing before actors, their borrowed light targets and texture leases retire.
		yield* Effect.addFinalizer(() => application.frames.closeFx);

		const createFaceFx = (visual: TileActorVisual, index: number, revision: number) =>
			Effect.gen(function* () {
				const item: TileActorItem = {
					...visual,
					id: `preview:${revision}:${index}`,
					revision: String(revision),
					location: {
						scope: "board",
						space: "atmosphere-preview",
						position: {
							x: composition === "item" ? 1 : 1 + (index % 3) * 2,
							y: composition === "item" ? 1 : 1 + Math.floor(index / 3) * 2,
						},
					},
					running: false,
					primaryAction: {
						kind: "none",
					},
				};
				const actor = yield* Effect.acquireRelease(
					createTileActorFx({
						frames: application.frames,
						item,
						palette,
						textures,
						foregroundLayer,
						glowLayer,
					}),
					(actor) =>
						Effect.gen(function* () {
							const released = yield* store.releaseActorFx(actor.item.id);
							if (released === null) yield* destroyTileActorFx(actor);
							else yield* store.destroyExitingActorFx(released);
						}),
				);
				actor.container.eventMode = "none";
				actor.size = layout.cellSize;
				actor.container.position.set(
					item.location.position.x * layout.cellSize,
					item.location.position.y * layout.cellSize,
				);
				yield* updateActorVisualFx({
					visual: actor.currentVisual,
					item,
					palette,
					size: layout.cellSize,
				});
				yield* Effect.callback<void>((resumeFn) => {
					runSyncFn(
						whenVisualReadyFx({
							visual: actor.currentVisual,
							onReadyFn: () => resumeFn(Effect.void),
							onCancelFn: () => resumeFn(Effect.interrupt),
						}),
					);
				});
				return actor;
			});

		const updateFx = (frame: createAtmospherePreviewFx.Frame, settled = false) =>
			Effect.gen(function* () {
				if (closed) return;
				const ownGeneration = ++generation;
				const changedLighting = environment.lighting !== frame.lighting;
				const incoming = yield* Scope.make();
				let adopted = false;
				yield* Effect.gen(function* () {
					yield* background.prepareFx(
						[
							frame.lighting,
						],
						(uid) => {
							const material = frame.backgroundMaterials?.find(
								({ definition }) => definition.uid === uid,
							);
							return material === undefined
								? Effect.fail(
										new Error(`Background Material ${uid} is unavailable.`),
									)
								: Effect.succeed(material);
						},
					);
					const actors = yield* Effect.forEach(frame.items, (item, index) =>
						item === undefined
							? Effect.succeed(undefined)
							: createFaceFx(item, index, ownGeneration),
					).pipe(Scope.provide(incoming));
					if (closed || ownGeneration !== generation) return;
					yield* Effect.gen(function* () {
						const previous = facesScope;
						facesScope = incoming;
						adopted = true;
						if (previous !== undefined) yield* Scope.close(previous, Exit.void);
						for (const actor of actors) {
							if (actor === undefined) continue;
							artwork.addChild(actor.container);
							yield* store.setActorFx(actor);
							const face = actor.currentVisual;
							occlusionLayer.attach(face.primaryOcclusion);
						}
						environment = {
							lighting: frame.lighting,
						};
						lights = frame.lights ?? [];
						if (composition === "item") {
							// The surrounding ground retains the shared lighting/shadow path;
							// only camera framing closes in on the one Item and its halo.
							itemSpan = readItemPreviewSpanFn(frame.items);
						}
						yield* fitFx;
						yield* settled || changedLighting
							? lighting.setStaticTimeFx(frame.time)
							: lighting.setTimeFx(frame.time);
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
		const runScopedFx = (operation: Effect.Effect<void, unknown>) =>
			Effect.gen(function* () {
				const fiber = yield* Effect.forkIn(operation, scope);
				yield* Fiber.join(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber)));
			});
		const captures = yield* Semaphore.make(1);
		return {
			setCameraFx: (next) =>
				Effect.suspend(() => {
					if (closed) return Effect.void;
					camera = next;
					return fitFx;
				}),
			updateFx: (frame) => runScopedFx(updateFx(frame)),
			renderToCanvasFx: (frame, target) =>
				runScopedFx(
					captures.withPermits(1)(
						Effect.gen(function* () {
							const expectedGeneration = generation + 1;
							yield* updateFx(frame, true);
							yield* Effect.try({
								try: () => {
									if (closed || generation !== expectedGeneration)
										throw new Error(
											"The preview frame was retired before capture.",
										);
									const context = target.getContext("2d");
									if (context === null)
										throw new Error("The preview canvas is unavailable.");
									// Flush and copy in one synchronous turn before compositing clears WebGL.
									runSyncFn(application.frames.flushFx);
									const source = application.app.canvas;
									target.width = source.width;
									target.height = source.height;
									context.drawImage(source, 0, 0);
								},
								catch: (cause) => cause,
							});
						}),
					),
				),
			closeFx,
		} satisfies createAtmospherePreviewFx.Runtime;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
