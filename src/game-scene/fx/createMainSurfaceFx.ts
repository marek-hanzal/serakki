import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import {
	BufferAttribute,
	BufferGeometry,
	Group,
	LineBasicMaterial,
	LineSegments,
	Mesh,
	MeshBasicMaterial,
	MeshBasicNodeMaterial,
	Raycaster,
	ReplaceStencilOp,
	Vector2,
	type Intersection,
} from "three/webgpu";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { DropFeedback } from "~/game-scene/service/DropFeedback";
import { drawMaskFx } from "~/game-scene/fx/drawMaskFx";
import { boardStencil } from "~/tile-rendering/constant/boardStencil";
import { readSlotFn } from "~/game-scene/fn/readSlotFn";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import { readSpaceCellsFn } from "~/space/fn/readSpaceCellsFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

interface CreateMainSurfaceProps {
	readonly application: SceneApplication;
	readonly dropFeedback: DropFeedback;
	readonly game: Pick<GameEngine, "config">;
	readonly initialBoard: GameViewSchema.Board;
	readonly palette: ScenePalette;
	readonly showGridLines?: boolean;
}

/** Owns main-scene geometry, layers, masks, hit testing and drop feedback paint. */
export const createMainSurfaceFx = Effect.fn("createMainSurfaceFx")(
	({
		application,
		dropFeedback,
		game,
		initialBoard,
		palette: initialPalette,
		showGridLines,
	}: CreateMainSurfaceProps) =>
		Effect.gen(function* () {
			const actorStore = yield* MainActorStore;
			let palette = initialPalette;
			let board = initialBoard;
			let layoutRevision = 0;
			const readGeometryFn = (): SpaceGeometry => {
				const definition = game.config.spaces.find((space) => space.uid === board.spaceUid);
				if (definition === undefined)
					throw new Error(`Missing Board definition ${board.spaceUid}.`);
				return definition;
			};
			let geometry = readGeometryFn();
			let layout: SurfaceLayout = readMainLayoutFn({
				boardHeight: geometry.height,
				boardWidth: geometry.width,
			});
			let drawnGeometry: SpaceGeometry | undefined;

			const boardPresentationLayer = new Group();
			boardPresentationLayer.name = "BoardPresentation";
			const boardActorLayer = new Group();
			boardActorLayer.name = "BoardActors";
			const transientActorLayer = new Group();
			transientActorLayer.name = "TransientActors";
			const ground = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial());
			ground.name = "BoardFloor";
			ground.visible = false;
			const topMask = new Mesh(
				new BufferGeometry(),
				new MeshBasicMaterial({
					colorWrite: false,
					depthTest: false,
					depthWrite: false,
					fog: false,
					stencilWrite: true,
					stencilWriteMask: boardStencil.top,
					stencilRef: boardStencil.top,
					stencilZPass: ReplaceStencilOp,
				}),
			);
			topMask.name = "BoardTopMask";
			// The world bitmap and optical Glow read this silhouette in their respective targets.
			topMask.layers.enable(1);
			topMask.visible = false;
			const grid = new LineSegments(
				new BufferGeometry(),
				new LineBasicMaterial({
					color: palette.line,
					transparent: true,
					opacity: 0.55,
					depthWrite: false,
				}),
			);
			grid.visible = showGridLines === true;
			boardPresentationLayer.add(
				ground,
				topMask,
				grid,
				dropFeedback.container,
				boardActorLayer,
				transientActorLayer,
			);
			application.stage.add(boardPresentationLayer);
			let closed = false;

			const readLocationPoseFn = (location: BoardLocationSchema.Type) => {
				if (
					location.space === board.space &&
					isSpaceCellFn({
						geometry,
						position: location.position,
					})
				) {
					return {
						layer: boardActorLayer,
						size: layout.cellSize,
						x: layout.x + location.position.x * layout.cellSize,
						y: layout.y + location.position.y * layout.cellSize,
					};
				}
				return null;
			};

			const readTargetLocationFn = (
				target: MainInteractionSurface.DropTarget,
			): BoardLocationSchema.Type => ({
				scope: LocationScopeEnumSchema.enum.Board,
				space: board.space,
				position: {
					x: target.x,
					y: target.y,
				},
			});

			const readTargetFactsFromTargetFx = (
				target: MainInteractionSurface.DropTarget | null,
			): Effect.Effect<MainInteractionSurface.TargetFacts, never, never> =>
				Effect.gen(function* () {
					if (target === null) {
						return {
							commandTarget: null,
							occupant: null,
							stableKey: JSON.stringify([
								"unsupported",
								layoutRevision,
							]),
							target: null,
						};
					}
					const location = readTargetLocationFn(target);
					const occupant = yield* actorStore.readCanonicalOccupantFx(location);
					return {
						commandTarget: {
							kind: "slot" as const,
							location,
							occupant:
								occupant === null
									? null
									: {
											itemId: occupant.id,
											itemUid: occupant.itemUid,
										},
						},
						occupant,
						stableKey: JSON.stringify([
							layoutRevision,
							location.scope,
							location.space,
							location.position.x,
							location.position.y,
							occupant?.id ?? null,
							occupant?.itemUid ?? null,
						]),
						target,
					};
				});

			const readDropTargetFn = (
				x: number,
				y: number,
			): MainInteractionSurface.DropTarget | null => {
				const boardSlot = readSlotFn({
					surface: layout,
					x,
					y,
				});
				return boardSlot === null ||
					!isSpaceCellFn({
						geometry,
						position: boardSlot,
					})
					? null
					: {
							kind: "slot" as const,
							layout,
							...boardSlot,
						};
			};

			const raycaster = new Raycaster(),
				pointerNdc = new Vector2();
			// Detached picking borrows geometry/materials; it never renders or owns their disposal.
			const hitMesh = new Mesh(ground.geometry, ground.material);
			const hits: Intersection[] = [];
			const readHitActorFx = (pointer: { readonly x: number; readonly y: number }) =>
				Effect.sync(() => {
					if (closed) return null;
					pointerNdc.set(
						(pointer.x / application.screen.width) * 2 - 1,
						1 - (pointer.y / application.screen.height) * 2,
					);
					application.scene.updateMatrixWorld(true);
					raycaster.setFromCamera(pointerNdc, application.camera);
					const originZ = raycaster.ray.origin.z;
					let nearestActor: TileActor | null = null;
					let nearestDistance = Infinity;
					for (const actor of actorStore.actors.values()) {
						if (
							// biome-ignore lint/plugin/review-long-condition: A pick must belong to a live, visible actor outside the drag layer.
							actor.closed ||
							actor.dragging ||
							!actor.interactive ||
							actor.opacity <= 0 ||
							!actor.container.visible
						)
							continue;
						// Keep the hit silhouette at its ground pose while the artwork dodges the pointer.
						raycaster.ray.origin.z = originZ + actor.container.position.z;
						for (const visual of actor.visuals) {
							if (
								visual.textureState !== "ready" ||
								visual.opacity <= 0 ||
								!visual.container.visible ||
								!visual.primary.visible
							)
								continue;
							hitMesh.geometry = visual.primary.geometry;
							hitMesh.material = visual.primary.material;
							hitMesh.layers.mask = visual.primary.layers.mask;
							// Skip only hover growth; authored layout, lifecycle and drop feedback retain their pose.
							hitMesh.matrixWorld
								.copy(actor.lifecycleLayer.matrixWorld)
								.multiply(actor.visualLayer.matrix)
								.multiply(visual.container.matrix)
								.multiply(visual.primary.matrix);
							hits.length = 0;
							raycaster.intersectObject(hitMesh, false, hits);
							const bounds = visual.alphaBounds;
							const hit = hits.find(({ uv }) => {
								if (bounds === undefined || uv === undefined) return true;
								const y = 1 - uv.y;
								return (
									uv.x >= bounds.left &&
									uv.x <= bounds.right &&
									y >= bounds.top &&
									y <= bounds.bottom
								);
							});
							if (hit !== undefined && hit.distance < nearestDistance) {
								nearestActor = actor;
								nearestDistance = hit.distance;
							}
						}
					}
					return nearestActor;
				});

			const closeExitFx = yield* Effect.cached(
				Effect.sync(() => {
					closed = true;
				}).pipe(
					Effect.ensuring(
						Effect.sync(() => {
							if (dropFeedback.container.parent === boardPresentationLayer)
								dropFeedback.container.removeFromParent();
						}),
					),
					Effect.ensuring(Effect.sync(() => boardPresentationLayer.removeFromParent())),
					Effect.ensuring(Effect.sync(() => boardPresentationLayer.clear())),
					Effect.ensuring(Effect.sync(() => ground.geometry.dispose())),
					Effect.ensuring(Effect.sync(() => topMask.geometry.dispose())),
					Effect.ensuring(Effect.sync(() => topMask.material.dispose())),
					Effect.ensuring(Effect.sync(() => grid.geometry.dispose())),
					Effect.ensuring(Effect.sync(() => grid.material.dispose())),
					Effect.exit,
					Effect.uninterruptible,
				),
			);
			return {
				ground,
				readHitActorFx,
				readLayoutFn: () => layout,
				readGeometryFn: () => geometry,
				transientActorLayer,
				closeFx: closeExitFx.pipe(
					Effect.flatMap((exit) => exit),
					Effect.uninterruptible,
				),
				readActorPoseFx: Effect.fn("MainSurface.readActorPoseFx")((item) =>
					Effect.sync(() => readLocationPoseFn(item.location)),
				),
				readBoardPoseFx: Effect.fn("MainSurface.readBoardPoseFx")((location) =>
					Effect.sync(() => readLocationPoseFn(location)),
				),
				readTargetFactsFx: Effect.fn("MainSurface.readTargetFactsFx")(
					(x, y, hitActor?: TileActor | null) =>
						Effect.gen(function* () {
							const hit =
								hitActor === undefined
									? yield* readHitActorFx(
											application.projectFn({
												x,
												y,
											}),
										)
									: hitActor;
							const location = hit?.item.location;
							const target = match(location)
								.returnType<MainInteractionSurface.DropTarget | null>()
								.with(
									{
										space: board.space,
										position: P.select(),
									},
									(position) => ({
										kind: "slot",
										layout,
										x: position.x,
										y: position.y,
									}),
								)
								.otherwise(() => readDropTargetFn(x, y));
							return yield* readTargetFactsFromTargetFx(target);
						}),
				),
				redrawFx: Effect.gen(function* () {
					layoutRevision += 1;
					geometry = readGeometryFn();
					layout = readMainLayoutFn({
						boardHeight: geometry.height,
						boardWidth: geometry.width,
					});

					if (
						drawnGeometry?.width !== geometry.width ||
						drawnGeometry.height !== geometry.height ||
						drawnGeometry.mask !== geometry.mask
					) {
						yield* drawMaskFx({
							mesh: ground,
							topMask,
							surface: layout,
							geometry,
						});
						ground.visible = true;
						topMask.visible = true;
						if (showGridLines === true) {
							const segments = new Map<string, readonly number[]>();
							for (const cell of readSpaceCellsFn({
								geometry,
							})) {
								for (const [x0, y0, x1, y1] of [
									[
										cell.x,
										cell.y,
										cell.x + 1,
										cell.y,
									],
									[
										cell.x,
										cell.y + 1,
										cell.x + 1,
										cell.y + 1,
									],
									[
										cell.x,
										cell.y,
										cell.x,
										cell.y + 1,
									],
									[
										cell.x + 1,
										cell.y,
										cell.x + 1,
										cell.y + 1,
									],
								] as const) {
									segments.set(`${x0},${y0}:${x1},${y1}`, [
										x0 * layout.cellSize,
										y0 * layout.cellSize,
										0.5,
										x1 * layout.cellSize,
										y1 * layout.cellSize,
										0.5,
									]);
								}
							}
							grid.geometry.dispose();
							grid.geometry = new BufferGeometry();
							grid.geometry.setAttribute(
								"position",
								new BufferAttribute(
									new Float32Array(
										[
											...segments.values(),
										].flat(),
									),
									3,
								),
							);
						}
						drawnGeometry = geometry;
					}
					yield* application.frames.invalidateFx;
				}),
				renderHoverFeedbackFx: Effect.fn("MainSurface.renderHoverFeedbackFx")((target) =>
					dropFeedback.renderFx({
						color: palette.accent,
						slot: target,
						surface: target?.layout ?? null,
					}),
				),
				renderDropFeedbackFx: Effect.fn("MainSurface.renderDropFeedbackFx")(
					(
						target: MainInteractionSurface.DropTarget | null,
						kind: GameViewSchema.InteractionPreview["kind"] | null,
					) =>
						Effect.gen(function* () {
							const color = match(kind)
								.with(
									null,
									DropItemResultKind.Reject,
									DropItemResultKind.Ignored,
									() => palette.danger,
								)
								.otherwise(() => palette.accent);
							yield* dropFeedback.renderFx({
								color,
								slot: target,
								surface: target?.layout ?? null,
							});
							yield* application.frames.invalidateFx;
						}),
				),
				setPaletteFx: Effect.fn("MainSurface.setPaletteFx")((nextPalette) =>
					Effect.sync(() => {
						palette = nextPalette;
						grid.material.color.setHex(palette.line);
					}),
				),
				setBoardFx: Effect.fn("MainSurface.setBoardFx")((nextBoard) =>
					Effect.sync(() => {
						board = nextBoard;
						geometry = readGeometryFn();
					}),
				),
			} satisfies MainSurface;
		}),
);
