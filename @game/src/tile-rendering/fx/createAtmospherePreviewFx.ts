// long-file: 578 lines; one static Atmosphere preview runtime: application, textures, actors, lighting, background and item framing share one Scope, publication semaphore and cursor time.
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";
import { Effect, Exit, Fiber, Scope, Semaphore } from "effect";
import { BufferGeometry, Group, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { PointLight } from "~/lighting/type/PointLight";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createBoardOcclusionFx } from "~/game-scene/fx/createBoardOcclusionFx";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { drawMaskFx } from "~/game-scene/fx/drawMaskFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import { createAnimationDriverFx } from "~/tile-rendering/fx/createAnimationDriverFx";
import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";
import { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";

export namespace createAtmospherePreviewFx {
	export interface Item extends TileActorVisual {
		readonly position?: PositionSchema.Type;
	}
	export interface Frame {
		readonly lighting: AtmosphereLightingSchema.Type;
		/** A scrubbed frame reads the latest cursor at publication, after resources settle. */
		readonly time: number | "cursor";
		readonly items: readonly (Item | undefined)[];
		/** Omission uses the fixed sample; authored Spaces retain their actual floor and cells. */
		readonly space?: SpaceGeometry;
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
		readonly setCursorTimeFx: (time: number) => Effect.Effect<void>;
	}
}

// Authored preview geometry is prepared at frame admission, before native drawing.
const prepareGeometryFn = (geometry: SpaceGeometry): SpaceGeometry.Prepared => ({
	...geometry,
	topology: compileSpaceTopologyFn(geometry),
});

const minimumItemSpan = 1.35;

const sampleCenter: PositionSchema.Type = {
	x: 1,
	y: 1,
};

const sampleBoardPositions: readonly PositionSchema.Type[] = [
	{
		x: 1,
		y: 0,
	},
	{
		x: 1,
		y: 2,
	},
	{
		x: 0,
		y: 1,
	},
	{
		x: 2,
		y: 1,
	},
	{
		x: 0,
		y: 0,
	},
	{
		x: 2,
		y: 2,
	},
	{
		x: 2,
		y: 0,
	},
	{
		x: 0,
		y: 2,
	},
];

/** Fit the full image and its optical quads without alpha-dependent framing. */
const readItemPreviewFrameFn = (actors: Iterable<TileActor>, imageSize: number) => {
	const rectangles: {
		left: number;
		right: number;
		top: number;
		bottom: number;
	}[] = [];
	const includeSquareFn = (x: number, y: number, half: number) =>
		rectangles.push({
			left: x - half,
			right: x + half,
			bottom: y - half,
			top: y + half,
		});
	for (const { currentVisual: visual } of actors) {
		const artwork = visual.artworkLayout;
		if (artwork === undefined) continue;
		includeSquareFn(0, artwork.centerY, artwork.size / 2);
		const emission = visual.item.material.definition.emissive;
		if (
			emission !== undefined &&
			emission.intensity > 0 &&
			emission.bloom.intensity > 0 &&
			visual.primaryBloom !== undefined
		)
			includeSquareFn(
				0,
				artwork.centerY,
				(artwork.size * (1 + 2 * emission.bloom.radius)) / 2,
			);
		const glow = visual.item.material.definition.glow;
		if (glow === undefined || glow.intensity === 0 || visual.primaryGlowTexture === undefined)
			continue;
		const spread =
			glow.bloom.intensity > 0 && visual.primaryGlowBloom !== undefined
				? glow.bloom.radius
				: 0;
		includeSquareFn(
			(visual.size * glow.offset.x) / 100,
			artwork.centerY - (visual.size * glow.offset.y) / 100,
			(artwork.size * glow.scale * (1 + 2 * spread)) / 2,
		);
	}
	if (rectangles.length === 0)
		return {
			x: 0,
			y: imageSize / 2,
			span: minimumItemSpan,
		};
	let left = Infinity,
		right = -Infinity,
		top = -Infinity,
		bottom = Infinity;
	for (const rectangle of rectangles) {
		left = Math.min(left, rectangle.left);
		right = Math.max(right, rectangle.right);
		top = Math.max(top, rectangle.top);
		bottom = Math.min(bottom, rectangle.bottom);
	}
	return {
		x: (left + right) / 2,
		y: (top + bottom) / 2,
		span: Math.max(minimumItemSpan, (right - left) / imageSize, (top - bottom) / imageSize),
	};
};

/** A static Board composition owns no gameplay clock, interaction, Runtime or persistence. */
export const createAtmospherePreviewFx = Effect.fn("createAtmospherePreviewFx")(function* ({
	host,
	reportFailureFn,
	layout: composition = "board",
	zoom = 1,
	transparent = false,
}: {
	readonly host: HTMLElement;
	readonly reportFailureFn: (cause: unknown) => void;
	readonly layout?: "board" | "item";
	readonly zoom?: number;
	/** Thumbnail copies keep only material pixels, without ground or contact shadows. */
	readonly transparent?: boolean;
}) {
	const scope = yield* Scope.make();
	let closed = false;
	let generation = 0;
	let nextActorSlot = 0;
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
		const sourceIndex = yield* Effect.acquireRelease(
			createLightSourceIndexFx(),
			(owner) => owner.closeFx,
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
		const sampleLayout = readMainLayoutFn({
			boardWidth: 3,
			boardHeight: 3,
		});
		let layout = sampleLayout;
		const root = new Group();
		const artwork = new Group();
		const ground = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial());
		ground.visible = false;
		root.add(ground, artwork);
		application.stage.add(root);
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => root.removeFromParent()).pipe(
				Effect.ensuring(Effect.sync(() => root.clear())),
				Effect.ensuring(Effect.sync(() => ground.geometry.dispose())),
			),
		);

		const sampleGeometry = prepareGeometryFn({
			width: layout.columns,
			height: layout.rows,
			mask:
				composition === "board"
					? [
							sampleCenter,
						]
					: [],
		});
		let geometry = sampleGeometry;
		yield* drawMaskFx({
			mesh: ground,
			surface: layout,
			geometry,
		});
		ground.visible = !transparent;
		const store = yield* Effect.acquireRelease(
			createMainActorStoreFx(),
			(owner) => owner.closeFx,
		);
		let cursorTime = 0;
		let environment: AtmosphereEnvironment = {};
		let lights: readonly PointLight[] = [];
		let backgroundOwner: createAtmosphereBackgroundFx.Owner | undefined;
		const lighting = yield* Effect.acquireRelease(
			createBoardLightingFx({
				sourceIndex,
				captureBackgroundFx: (samples) =>
					backgroundOwner?.captureFx(samples) ?? Effect.succeed([]),
				time: 0,
				readEnvironmentFn: () => environment,
				readAdditionalSourcesFn: () => lights,
				application,
				surface: {
					ground,
					readLayoutFn: () => layout,
				},
				surfaceLighting: {
					sources,
					readSettingsFn: () => ({
						enabled: true,
						height: 2,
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
				readLayoutFn: () => layout,
				application,
				textures,
				enabled: !transparent,
				readSamplesFn: lighting.readBackgroundFn,
			}),
			(owner) => owner.closeFx,
		);
		backgroundOwner = background;
		const fitFx = Effect.gen(function* () {
			const { width, height } = application.screen;
			const bounds = application.readProjectedBoundsFn(layout);
			const imageSize = layout.cellSize * tileArtworkScale;
			const itemFrame = readItemPreviewFrameFn(store.actors.values(), imageSize);
			const scale =
				composition === "item"
					? Math.min(width, height) / (imageSize * itemFrame.span)
					: Math.min(width / bounds.width, height / (bounds.height + imageSize)) *
						0.8 *
						zoom;
			const center =
				composition === "item"
					? {
							x: itemFrame.x,
							y:
								(layout.cellSize * (1 + tileArtworkGroundAnchor)) / Math.SQRT2 -
								itemFrame.y,
						}
					: {
							x: bounds.x + bounds.width / 2,
							y: bounds.y + (bounds.height - imageSize) / 2,
						};
			application.view.scale = scale;
			application.view.x = width / 2 - center.x * scale;
			application.view.y = height / 2 - center.y * scale;
			yield* application.updateViewFx;
			yield* application.frames.invalidateFx;
		});
		yield* application.addResizeListenerFx(() => runSyncFn(fitFx));
		yield* fitFx;
		let facesScope: Scope.Closeable | undefined;
		const publications = yield* Semaphore.make(1);
		yield* Effect.addFinalizer(() =>
			Effect.suspend(() =>
				facesScope === undefined ? Effect.void : Scope.close(facesScope, Exit.void),
			),
		);
		// Stop drawing before actors, their borrowed light targets and texture leases retire.
		yield* Effect.addFinalizer(() => application.frames.closeFx);

		const createFaceFx = (
			visual: createAtmospherePreviewFx.Item,
			position: PositionSchema.Type,
			layout: SurfaceLayout,
		) =>
			Effect.gen(function* () {
				const item: TileActorItem = {
					...visual,
					id: ++nextActorSlot,
					// Private preview has no authored Item and never enters gameplay.
					itemUid: 0,
					location: {
						space: 0,
						position,
					},
					running: false,
					shortcutAvailable: false,
				};
				const actor = yield* Effect.acquireRelease(
					createTileActorFx({
						frames: application.frames,
						item,
						textures,
					}),
					(actor) =>
						Effect.gen(function* () {
							const released = yield* store.releaseActorFx(actor.item.id);
							if (released === null) yield* destroyTileActorFx(actor);
							else yield* store.destroyExitingActorFx(released);
						}),
				);
				actor.interactive = false;
				actor.size = layout.cellSize;
				actor.container.position.set(
					item.location.position.x * layout.cellSize,
					item.location.position.y * layout.cellSize,
					0,
				);
				yield* updateActorVisualFx({
					visual: actor.currentVisual,
					item,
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
				const nextGeometry =
					frame.space === undefined ? sampleGeometry : prepareGeometryFn(frame.space);
				const nextLayout =
					frame.space === undefined
						? sampleLayout
						: readMainLayoutFn({
								boardWidth: nextGeometry.width,
								boardHeight: nextGeometry.height,
							});
				const incoming = yield* Scope.make();
				let adopted = false;
				const prepareFrameFx = (publishPaletteFx: Effect.Effect<void>) =>
					Effect.gen(function* () {
						if (closed || ownGeneration !== generation) return;
						const actors = yield* Effect.forEach(frame.items, (item, index) => {
							const position =
								item?.position ??
								(composition === "item"
									? sampleCenter
									: sampleBoardPositions[index]);
							return item === undefined || position === undefined
								? Effect.succeed(undefined)
								: createFaceFx(item, position, nextLayout);
						}).pipe(Scope.provide(incoming));
						// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One accepted frame owns geometry, actors, lighting and palette; each guard protects a distinct part of the publication.
						const publishFrameFx = Effect.gen(function* () {
							if (closed || ownGeneration !== generation) return;
							facesScope = incoming;
							adopted = true;
							if (
								geometry.width !== nextGeometry.width ||
								geometry.height !== nextGeometry.height ||
								geometry.mask !== nextGeometry.mask
							) {
								layout = nextLayout;
								geometry = nextGeometry;
								yield* drawMaskFx({
									mesh: ground,
									surface: layout,
									geometry,
								});
							}
							for (const actor of actors) {
								if (actor === undefined) continue;
								artwork.add(actor.container);
								yield* store.setActorFx(actor);
							}
							const changedLighting = environment.lighting !== frame.lighting;
							environment = {
								lighting: frame.lighting,
							};
							lights = frame.lights ?? [];
							yield* fitFx;
							yield* publishPaletteFx;
							const time = frame.time === "cursor" ? cursorTime : frame.time;
							yield* settled ||
							changedLighting ||
							frame.space !== undefined ||
							frame.time === "cursor"
								? lighting.setStaticTimeFx(time)
								: lighting.setTimeFx(time);
							yield* application.frames.invalidateFx;
						});
						yield* Effect.gen(function* () {
							if (closed || ownGeneration !== generation) return;
							const previous = facesScope;
							if (previous !== undefined) yield* Scope.close(previous, Exit.void);
							facesScope = undefined;
							// Retirement may yield. A renderer frame must see the new lighting and palette together.
							runSyncFn(publishFrameFx);
						}).pipe(
							// Masked cleanup still yields cooperatively; retire and publish under one permit.
							Effect.uninterruptible,
							publications.withPermits(1),
						);
					});
				yield* background
					.prepareFx(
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
						prepareFrameFx,
					)
					.pipe(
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
			setCursorTimeFx: (time) =>
				publications.withPermits(1)(
					Effect.suspend(() => {
						if (closed) return Effect.void;
						cursorTime = time;
						return lighting.setStaticTimeFx(time);
					}),
				),
			updateFx: (frame) => runScopedFx(updateFx(frame)),
			renderToCanvasFx: (frame, target) =>
				runScopedFx(
					captures.withPermits(1)(
						Effect.gen(function* () {
							const expectedGeneration = generation + 1;
							yield* updateFx(frame, true);
							// Native pass textures are frame-cached. A hidden document may pause here;
							// interruption retires the request without waiting for visibility or a frame.
							yield* Effect.callback<void>((resumeFn) => {
								const request = window.requestAnimationFrame(() =>
									resumeFn(Effect.void),
								);
								return Effect.sync(() => window.cancelAnimationFrame(request));
							});
							yield* Effect.try({
								try: () => {
									if (closed || generation !== expectedGeneration)
										throw new Error(
											"The preview frame was retired before capture.",
										);
									const context = target.getContext("2d");
									if (context === null)
										throw new Error("The preview canvas is unavailable.");
									// Flush and copy in the same turn before another frame can replace it.
									runSyncFn(application.frames.flushFx);
									const source = application.canvas;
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
