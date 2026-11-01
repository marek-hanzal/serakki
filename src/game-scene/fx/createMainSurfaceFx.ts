import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { Effect } from "effect";
import { Container, Graphics, RenderLayer } from "pixi.js";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { DropFeedback } from "~/game-scene/service/DropFeedback";
import { drawMaskFx } from "~/game-scene/fx/drawMaskFx";
import { readSlotFn } from "~/game-scene/fn/readSlotFn";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

interface PixiSceneDropTarget {
	readonly kind: "slot";
	readonly layout: SurfaceLayout;
	readonly x: number;
	readonly y: number;
}

interface CreateMainSurfaceProps {
	readonly application: PixiApplicationOwner;
	readonly dropFeedback: DropFeedback;
	readonly game: Pick<GameEngine, "config" | "getTransitionSnapshotFn">;
	readonly palette: PixiScenePalette;
	readonly showGridLines?: boolean;
}

/** Owns main-scene geometry, layers, masks, hit testing and drop feedback paint. */
export const createMainSurfaceFx = Effect.fn("createMainSurfaceFx")(
	({
		application,
		dropFeedback,
		game,
		palette: initialPalette,
		showGridLines,
	}: CreateMainSurfaceProps) =>
		Effect.gen(function* () {
			const actorStore = yield* MainActorStore;
			let palette = initialPalette;
			let latestTransition = game.getTransitionSnapshotFn();
			let layoutRevision = 0;
			let geometry = yield* readBoardGeometryFx({
				runtime: latestTransition.runtime,
				space: latestTransition.runtime.currentSpace,
			}).pipe(Effect.provideService(GameConfigFx, game.config), Effect.orDie);
			let layout: SurfaceLayout = readMainLayoutFn({
				boardHeight: geometry.height,
				boardWidth: geometry.width,
			});
			let drawnGeometry: SpaceGeometry | undefined;

			const boardPresentationLayer = new Container({
				eventMode: "passive",
				label: "BoardPresentationLayer",
			});
			const gridLayer = new Container({
				eventMode: "none",
				label: "GridLayer",
			});
			const bloomContainer = new Container({
				eventMode: "passive",
				label: "AtmosphereBloomWorld",
			});
			const boardActorLayer = new Container({
				eventMode: "passive",
				label: "BoardActorLayer",
			});
			const transientActorLayer = new Container({
				eventMode: "passive",
				label: "TransientActorLayer",
			});
			const boardGrid = new Graphics({
				eventMode: "none",
				label: "BoardGrid",
			});
			const boardMask = new Graphics({
				eventMode: "none",
				label: "BoardMask",
			});
			const lightingContainer = new Container({
				eventMode: "none",
				label: "BoardIllumination",
			});
			const foregroundLayer = new RenderLayer();
			const glowLayer = new RenderLayer();
			const glowContainer = new Container({
				eventMode: "none",
				label: "MaterialGlowWorld",
			});
			glowContainer.addChild(glowLayer);
			glowContainer.mask = boardMask;
			const occlusionLayer = new RenderLayer();
			const occlusionContainer = new Container({
				eventMode: "none",
				label: "BoardContactShadows",
			});
			occlusionContainer.addChild(occlusionLayer);
			occlusionContainer.mask = boardMask;

			gridLayer.addChild(lightingContainer, boardGrid);
			boardGrid.mask = boardMask;
			lightingContainer.mask = boardMask;
			boardActorLayer.mask = boardMask;
			bloomContainer.addChild(
				gridLayer,
				dropFeedback.container,
				boardMask,
				occlusionContainer,
				boardActorLayer,
				transientActorLayer,
			);
			boardPresentationLayer.addChild(bloomContainer, glowContainer, foregroundLayer);
			application.stage.addChild(boardPresentationLayer);
			application.stage.eventMode = "static";
			let closed = false;

			const readLocationPoseFn = (location: TileActorItem["location"]) => {
				if (
					location.scope === LocationScopeEnumSchema.enum.Board &&
					location.space === latestTransition.runtime.currentSpace &&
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
				target: PixiSceneDropTarget,
			): TileActorItem["location"] => ({
				scope: LocationScopeEnumSchema.enum.Board,
				space: latestTransition.runtime.currentSpace,
				position: {
					x: target.x,
					y: target.y,
				},
			});

			const readTargetFactsFromTargetFx = (
				target: PixiSceneDropTarget | null,
			): Effect.Effect<MainInteractionSurface.TargetFacts, never, never> =>
				Effect.gen(function* () {
					if (target === null) {
						return {
							commandTarget: {
								kind: "unsupported" as const,
							},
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
											revision: occupant.revision,
										},
						},
						occupant,
						stableKey: JSON.stringify([
							layoutRevision,
							location.scope,
							location.scope === LocationScopeEnumSchema.enum.Board
								? location.space
								: null,
							location.position.x,
							location.position.y,
							occupant?.id ?? null,
							occupant?.revision ?? null,
						]),
						target,
					};
				});

			const readDropTargetFn = (x: number, y: number): PixiSceneDropTarget | null => {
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

			return {
				lightingContainer,
				bloomContainer,
				occlusionLayer,
				readLayoutFn: () => layout,
				readGeometryFn: () => geometry,
				foregroundLayer,
				glowLayer,
				transientActorLayer,
				closeFx: Effect.void.pipe(
					Effect.ensuring(
						Effect.sync(() => {
							if (closed) return;
							closed = true;
							// Drop feedback owns its own cleanup after the surface closes.
							if (dropFeedback.container.parent === bloomContainer) {
								bloomContainer.removeChild(dropFeedback.container);
							}
							if (!boardPresentationLayer.destroyed) {
								boardPresentationLayer.destroy({
									children: true,
								});
							}
						}),
					),
				),
				readActorPoseFx: Effect.fn("MainSurface.readActorPoseFx")((item) =>
					Effect.sync(() => readLocationPoseFn(item.location)),
				),
				readBoardPoseFx: Effect.fn("MainSurface.readBoardPoseFx")((location) =>
					Effect.sync(() => readLocationPoseFn(location)),
				),
				readTargetFactsFx: Effect.fn("MainSurface.readTargetFactsFx")((x, y) =>
					readTargetFactsFromTargetFx(readDropTargetFn(x, y)),
				),
				redrawFx: Effect.gen(function* () {
					layoutRevision += 1;
					geometry = yield* readBoardGeometryFx({
						runtime: latestTransition.runtime,
						space: latestTransition.runtime.currentSpace,
					}).pipe(Effect.provideService(GameConfigFx, game.config), Effect.orDie);
					layout = readMainLayoutFn({
						boardHeight: geometry.height,
						boardWidth: geometry.width,
					});

					boardGrid.clear();
					if (showGridLines === true) {
						for (let y = 0; y <= layout.rows; y += 1) {
							boardGrid
								.moveTo(layout.x, layout.y + y * layout.cellSize)
								.lineTo(layout.x + layout.width, layout.y + y * layout.cellSize);
						}
						for (let x = 0; x <= layout.columns; x += 1) {
							boardGrid
								.moveTo(layout.x + x * layout.cellSize, layout.y)
								.lineTo(layout.x + x * layout.cellSize, layout.y + layout.height);
						}
						boardGrid.stroke({
							color: palette.line,
							alpha: 0.55,
							width: 1,
						});
					}
					if (
						drawnGeometry?.width !== geometry.width ||
						drawnGeometry.height !== geometry.height ||
						drawnGeometry.mask !== geometry.mask
					) {
						yield* drawMaskFx({
							graphics: boardMask,
							surface: layout,
							geometry,
						});
						drawnGeometry = geometry;
					}
					yield* application.frames.invalidateFx;
				}),
				renderDropFeedbackFx: Effect.fn("MainSurface.renderDropFeedbackFx")(
					(
						target: PixiSceneDropTarget | null,
						kind: readDropItemPreviewFx.Result["kind"] | null,
					) =>
						Effect.gen(function* () {
							const accepted =
								kind !== null &&
								kind !== DropItemResultKind.Reject &&
								kind !== DropItemResultKind.Ignored;
							yield* dropFeedback.renderFx({
								color: accepted ? palette.accent : palette.danger,
								slot: target,
								surface: target?.layout ?? null,
							});
							yield* application.frames.invalidateFx;
						}),
				),
				setPaletteFx: Effect.fn("MainSurface.setPaletteFx")((nextPalette) =>
					Effect.sync(() => {
						palette = nextPalette;
					}),
				),
				setTransitionFx: Effect.fn("MainSurface.setTransitionFx")((transition) =>
					Effect.gen(function* () {
						geometry = yield* readBoardGeometryFx({
							runtime: transition.runtime,
							space: transition.runtime.currentSpace,
						}).pipe(Effect.provideService(GameConfigFx, game.config), Effect.orDie);
						latestTransition = transition;
					}),
				),
			} satisfies MainSurface;
		}),
);
