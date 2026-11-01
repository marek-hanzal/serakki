import { Effect, Exit, Scope } from "effect";
import { CanvasSource, Sprite, Texture } from "pixi.js";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { readSurfaceMaskShapesFn } from "~/game-scene/fn/readSurfaceMaskShapesFn";
import { createArtworkShadowTextureFx } from "~/tile-rendering/fx/createArtworkShadowTextureFx";

/** One geometry-scoped Item AO bake below the Board, outside its receiving mask and bloom. */
export const createBoardOcclusionFx = Effect.fn("createBoardOcclusionFx")(function* ({
	application,
	readLayoutFn,
	readGeometryFn,
	readColorFn,
	readEnabledFn = () => true,
	enabled = true,
}: {
	readonly application: PixiApplicationOwner;
	readonly readLayoutFn: () => SurfaceLayout;
	readonly readGeometryFn: () => SpaceGeometry;
	readonly readColorFn: () => number;
	readonly readEnabledFn?: () => boolean;
	readonly enabled?: boolean;
}) {
	if (!enabled)
		return {
			closeFx: Effect.void,
		};
	const scope = yield* Scope.make();
	const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
	let closed = false;
	let maskScope: Scope.Closeable | undefined;
	let previousGeometry: SpaceGeometry | undefined;
	let previousCellSize: number | undefined;
	// Effect.cached retains the complete Exit, including defects; close failures replay without re-running finalizers.
	const closeFx = (yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
		}).pipe(Effect.ensuring(Scope.close(scope, Exit.void)), Effect.uninterruptible),
	)).pipe(Effect.uninterruptible);
	return yield* Effect.gen(function* () {
		yield* Effect.addFinalizer(() =>
			Effect.suspend(() =>
				maskScope === undefined ? Effect.void : Scope.close(maskScope, Exit.void),
			),
		);
		const sprite = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Sprite({
						texture: Texture.EMPTY,
						label: "BoardAO",
						eventMode: "none",
						blendMode: "multiply",
						alpha: 0.8,
					}),
			),
			(sprite) => Effect.sync(() => sprite.destroy()),
		);
		application.stage.addChildAt(sprite, 0);

		const prepareFx = Effect.gen(function* () {
			if (closed) return;
			const color = readColorFn();
			sprite.visible = color !== 0xffffff && readEnabledFn();
			if (!sprite.visible) return;
			const layout = readLayoutFn(),
				geometry = readGeometryFn();
			if (
				previousGeometry?.width !== geometry.width ||
				previousGeometry.height !== geometry.height ||
				previousGeometry.mask !== geometry.mask ||
				previousCellSize !== layout.cellSize
			) {
				const incoming = yield* Scope.make();
				const texture = yield* Effect.gen(function* () {
					const ratio = Math.min(1, 512 / Math.max(layout.width, layout.height));
					const canvas = document.createElement("canvas");
					canvas.width = Math.max(1, Math.round(layout.width * ratio));
					canvas.height = Math.max(1, Math.round(layout.height * ratio));
					const context = canvas.getContext("2d");
					if (context === null)
						return yield* Effect.die(new Error("Board AO canvas is unavailable."));
					context.scale(ratio, ratio);
					context.translate(-layout.x, -layout.y);
					context.fillStyle = "white";
					for (const { x, y, width, height, radius } of readSurfaceMaskShapesFn({
						surface: layout,
						geometry,
					})) {
						context.beginPath();
						context.roundRect(x, y, width, height, radius);
						context.fill();
					}
					const source = yield* Effect.acquireRelease(
						Effect.sync(
							() =>
								new Texture({
									source: new CanvasSource({
										resource: canvas,
									}),
								}),
						),
						(texture) => Effect.sync(() => texture.destroy(true)),
					);
					const masks = yield* Effect.acquireRelease(
						createArtworkShadowTextureFx(source, {
							occlusionBlurScale: 0.25,
							occlusionFadeStart: 0.9,
						}),
						(masks) =>
							Effect.sync(() => masks.shadow.destroy(true)).pipe(
								Effect.ensuring(Effect.sync(() => masks.occlusion.destroy(true))),
							),
					);
					return masks.occlusion;
				}).pipe(
					Scope.provide(incoming),
					Effect.onError(() => Scope.close(incoming, Exit.void)),
				);
				const previous = maskScope;
				maskScope = incoming;
				sprite.texture = texture;
				previousGeometry = geometry;
				previousCellSize = layout.cellSize;
				if (previous !== undefined) yield* Scope.close(previous, Exit.void);
			}
			// The Board uses a narrower resting outline than an Item, with the same fixed multiply alpha.
			const size = Math.max(layout.width, layout.height),
				spread = size * 0.005;
			sprite.tint = color;
			sprite.position.set(layout.x - spread, layout.y - spread + size * 0.000625);
			sprite.width = layout.width + spread * 2;
			sprite.height = layout.height + spread * 2;
		}).pipe(Effect.uninterruptible);
		yield* prepareFx;
		yield* Effect.acquireRelease(
			application.frames.addBeforeRenderListenerFx(() => runSyncFn(prepareFx)),
			(removeFn) => Effect.sync(removeFn),
		);
		return {
			closeFx,
		};
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
