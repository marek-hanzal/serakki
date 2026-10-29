import { readBoardSizeFn } from "~/game-runtime/fn/readBoardSizeFn";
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
import { drawSurfaceFx } from "~/game-scene/fx/drawSurfaceFx";
import { readSlotFn } from "~/game-scene/fn/readSlotFn";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { createBoardAtmosphereOverlayFx } from "~/game-scene/fx/createBoardAtmosphereOverlayFx";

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
			let lighting: AtmosphereLighting | undefined;
			let overlay: createBoardAtmosphereOverlayFx.Owner | undefined;
			let latestTransition = game.getTransitionSnapshotFn();
			let layoutRevision = 0;
			const initialSize = readBoardSizeFn({
				config: game.config,
				runtime: latestTransition.runtime,
				space: latestTransition.runtime.currentSpace,
			});
			let layout: SurfaceLayout = readMainLayoutFn({
				boardHeight: initialSize.height,
				boardWidth: initialSize.width,
			});

			const boardPresentationLayer = new Container({
				eventMode: "passive",
				label: "BoardPresentationLayer",
			});
			const gridLayer = new Container({
				eventMode: "none",
				label: "GridLayer",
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
			const cellGraphics = [
				new Graphics({
					eventMode: "none",
					label: "BoardCellsA",
				}),
				new Graphics({
					eventMode: "none",
					label: "BoardCellsB",
				}),
			] as const;
			const boardMask = new Graphics({
				eventMode: "none",
				label: "BoardMask",
			});
			const multiplyContainer = new Container({
				eventMode: "none",
				label: "ArtworkMultiplyEffects",
			});
			const screenContainer = new Container({
				eventMode: "none",
				label: "ArtworkScreenEffects",
			});
			const atmosphereContainer = new Container({
				eventMode: "none",
				label: "BoardAtmosphere",
				visible: false,
			});
			const foregroundLayer = new RenderLayer();
			const effectLayers = {
				multiply: new RenderLayer(),
				screen: new RenderLayer(),
			};
			const shadowLayer = new RenderLayer();
			const shadowContainer = new Container({
				eventMode: "none",
				label: "ArtworkShadows",
			});
			shadowContainer.addChild(shadowLayer);
			shadowContainer.mask = boardMask;
			// Render order is independent of logical parenting: transforms and visual crossfades stay actor-owned.
			multiplyContainer.addChild(effectLayers.multiply);
			screenContainer.addChild(effectLayers.screen);
			multiplyContainer.mask = screenContainer.mask = boardMask;

			gridLayer.addChild(...cellGraphics, boardGrid);
			boardGrid.mask = boardMask;
			for (const cells of cellGraphics) cells.mask = boardMask;
			boardActorLayer.mask = boardMask;
			boardPresentationLayer.addChild(
				gridLayer,
				dropFeedback.container,
				boardMask,
				shadowContainer,
				boardActorLayer,
				transientActorLayer,
				multiplyContainer,
				atmosphereContainer,
				screenContainer,
				foregroundLayer,
			);
			application.stage.addChild(boardPresentationLayer);
			application.stage.eventMode = "static";
			let closed = false;

			const readLocationPoseFn = (location: TileActorItem["location"]) => {
				if (
					location.scope === LocationScopeEnumSchema.enum.Board &&
					location.space === latestTransition.runtime.currentSpace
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
				return boardSlot === null
					? null
					: {
							kind: "slot" as const,
							layout,
							...boardSlot,
						};
			};

			return {
				effectLayers,
				shadowLayer,
				foregroundLayer,
				transientActorLayer,
				closeFx: Effect.suspend(() => overlay?.closeFx ?? Effect.void).pipe(
					Effect.ensuring(
						Effect.sync(() => {
							if (closed) return;
							closed = true;
							// Drop feedback owns its own cleanup after the surface closes.
							if (dropFeedback.container.parent === boardPresentationLayer) {
								boardPresentationLayer.removeChild(dropFeedback.container);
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
					const size = readBoardSizeFn({
						config: game.config,
						runtime: latestTransition.runtime,
						space: latestTransition.runtime.currentSpace,
					});
					layout = readMainLayoutFn({
						boardHeight: size.height,
						boardWidth: size.width,
					});

					yield* drawSurfaceFx({
						showGridLines,
						graphics: boardGrid,
						lineColor: palette.line,
						slotColors: [
							palette.gridA,
							palette.gridB,
						],
						surface: layout,
						surfaceColor: palette.surface,
						slotGraphics: cellGraphics,
					});
					cellGraphics[0].tint = lighting?.board?.a ?? palette.gridA;
					cellGraphics[1].tint = lighting?.board?.b ?? palette.gridB;
					if (overlay !== undefined && lighting !== undefined)
						yield* overlay.setLightingFx(lighting);
					yield* drawMaskFx({
						graphics: boardMask,
						surface: layout,
					});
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
				setLightingFx: Effect.fn("MainSurface.setLightingFx")(function* (
					next: AtmosphereLighting,
				) {
					if (closed) return;
					lighting = next;
					cellGraphics[0].tint = next.board?.a ?? palette.gridA;
					cellGraphics[1].tint = next.board?.b ?? palette.gridB;
					const visible =
						next.ambient.alpha +
							next.sun.alpha +
							next.moon.alpha +
							next.twilight.alpha >
						0;
					if (overlay === undefined && visible)
						yield* Effect.uninterruptible(
							createBoardAtmosphereOverlayFx({
								application,
								container: atmosphereContainer,
								readLayoutFn: () => layout,
							}).pipe(
								Effect.tap((owner) =>
									Effect.sync(() => {
										overlay = owner;
									}),
								),
							),
						);
					if (overlay !== undefined) yield* overlay.setLightingFx(next);
					yield* application.frames.invalidateFx;
				}),
				setTransitionFx: Effect.fn("MainSurface.setTransitionFx")((transition) =>
					Effect.sync(() => {
						latestTransition = transition;
					}),
				),
			} satisfies MainSurface;
		}),
);
