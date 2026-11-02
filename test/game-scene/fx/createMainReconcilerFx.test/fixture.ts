import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { captureGamePresentationFactsFn } from "~/game-view/fn/captureGamePresentationFactsFn";
import { projectGamePresentationHintsFn } from "~/game-view/fn/projectGamePresentationHintsFn";
import { beforeEach, vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";

import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";

import { Container, Graphics, RenderLayer } from "pixi.js";

import { Effect } from "effect";

import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";

import { MainActorStore } from "~/tile-rendering/service/MainActorStore";

import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";

import { MainSurface } from "~/game-scene/service/MainSurface";

import { createDropPresentationFx } from "~/tile-interaction/fx/createDropPresentationFx";

import type { GameEngine } from "~/playable-game/type/GameEngine";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

import { createMainReconcilerFx } from "~/game-scene/fx/createMainReconcilerFx";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";

import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import { createDragActor } from "~test/tile-interaction/fx/MainDragController.test/actors";

const projectionState = vi.hoisted(
	(): {
		main: TileActorItem[];
	} => ({
		main: [],
	}),
);

export const projectionProbeState = projectionState;

const createdVisualState = vi.hoisted(
	(): {
		created: unknown[];
	} => ({
		created: [],
	}),
);

export const __fixture_createdVisualState = createdVisualState;

vi.mock("~/tile-presentation/fx/readTileActorFromViewFx", () => ({
	readTileActorFromViewFx: ({ actor }: { actor: GameViewSchema.Actor }) =>
		Effect.sync(() => {
			const item = projectionState.main.find((item) => item.id === actor.id);
			if (item === undefined) throw new Error(`Missing hydrated actor ${actor.id}`);
			return item;
		}),
}));

vi.mock("~/tile-rendering/fx/createActorVisualFx", async () => {
	const { Effect: EffectModule } = await import("effect");
	const { createDragActor } = await import(
		"~test/tile-interaction/fx/MainDragController.test/actors"
	);
	return {
		createActorVisualFx: ({
			item,
			size,
		}: {
			readonly item: TileActorItem;
			readonly size: number;
		}) =>
			EffectModule.sync(() => {
				const visual = createDragActor(item).currentVisual;
				visual.container.label = `TestVisual:${item.revision}`;
				visual.size = size;
				visual.textureGeneration = 1;
				visual.textureState = "loading";
				createdVisualState.created.push(visual);
				return visual;
			}),
	};
});

vi.mock("~/tile-rendering/fx/updateTileActorFx", async () => {
	const { Effect: EffectModule } = await import("effect");
	return {
		updateTileActorFx: ({
			actor,
			item,
			size,
		}: {
			readonly actor: PixiTileActor;
			readonly item: TileActorItem;
			readonly size: number;
		}) =>
			EffectModule.sync(() => {
				actor.item = item;
				actor.size = size;
			}),
	};
});

export const boardLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
};

export const createItem = (
	id: string,
	location: TileActorItem["location"],
	overrides: Partial<TileActorItem> = {},
): TileActorItem => ({
	id,
	itemUid: "water",

	location,

	shortcutAvailable: false,
	revision: `revision:${id}`,
	running: false,

	artworkScale: 0.8,
	material: createTestArtworkMaterial("resource:water"),
	...overrides,
});

export const createRuntimeItem = (
	item: TileActorItem,
	location: RuntimeItemSchema.Type["location"] = item.location,
): RuntimeItemSchema.Type => ({
	id: item.id,
	item: ItemSchema.parse({
		ui: "simple-production",
		trigger: "open",
		...constantConditions,
		uid: item.itemUid,
		progress: "default",
		title: item.itemUid,
		artwork: {
			scale: item.artworkScale,
			materialUid: item.material.definition.uid,
		},
	}),
	location,
	revision: item.revision,
});

export const createVisual = (
	item: TileActorItem,
	textureState: ActorVisual["textureState"] = "ready",
) => {
	const visual = createDragActor(item).currentVisual;
	visual.container.label = `CurrentVisual:${item.revision}`;
	visual.textureGeneration = 1;
	visual.textureState = textureState;
	return visual;
};

const visibleItems = new Map<string, TileActorItem>();
export const createActor = (item: TileActorItem): PixiTileActor => {
	visibleItems.set(item.id, item);
	const container = new Container({
		eventMode: "static",
	});
	container.alpha = 1;
	container.position.set(40, 60);
	const lifecycleLayer = new Container();
	const hoverLayer = new Container();
	const visualLayer = new Container();
	const progressBar = new Graphics();
	const currentVisual = createVisual(item);
	visualLayer.addChild(currentVisual.container);
	hoverLayer.addChild(visualLayer);
	lifecycleLayer.addChild(hoverLayer);
	container.addChild(lifecycleLayer);
	return {
		instanceId: `test:${item.id}`,
		container,
		lifecycleLayer,
		hoverLayer,
		visualLayer,
		progressBar,
		visuals: new Set([
			currentVisual,
		]),
		currentVisual,
		pendingVisual: null,
		item,
		size: 80,
		visualTransitionGeneration: 0,
		dragging: false,
		dragOcclusion: 0,
		dragOffsetX: 0,
		dragOffsetY: 0,
		onPointerDownFn: null,
		onPointerEnterFn: null,
		onPointerLeaveFn: null,
	} satisfies PixiTileActor;
};

export const createActorStore = (actor: PixiTileActor) => {
	const actors = new Map([
		[
			actor.item.id,
			actor,
		],
	]);
	const canonicalItems = new Map([
		[
			actor.item.id,
			actor.item,
		],
	]);
	const exitingActors = new Set<PixiTileActor>();
	return {
		actors,
		canonicalItems,
		store: {
			actors,
			exitingActors,
			canonicalItems,
			closeFx: Effect.void,
			destroyExitingActorFx: (exitingActor: PixiTileActor) =>
				Effect.gen(function* () {
					exitingActors.delete(exitingActor);
					yield* destroyTileActorFx(exitingActor);
				}),
			readCanonicalOccupantFx: (location: TileActorItem["location"]) =>
				Effect.succeed(
					Array.from(canonicalItems.values()).find(
						(item) => JSON.stringify(item.location) === JSON.stringify(location),
					) ?? null,
				),
			replaceCanonicalItemsFx: (items: ReadonlyArray<TileActorItem>) =>
				Effect.sync(() => {
					canonicalItems.clear();
					for (const item of items) canonicalItems.set(item.id, item);
				}),
			releaseActorFx: (actorId: string) =>
				Effect.sync(() => {
					const released = actors.get(actorId) ?? null;
					actors.delete(actorId);
					if (released !== null) {
						released.container.eventMode = "none";
						exitingActors.add(released);
					}
					return released;
				}),
			setActorFx: (nextActor: PixiTileActor) =>
				Effect.sync(() => {
					exitingActors.delete(nextActor);
					actors.set(nextActor.item.id, nextActor);
				}),
		} satisfies MainActorStore,
	};
};

export const createAnimator = () => {
	const animations: ActorAnimator.Animation[] = [];
	const activeChannels = new WeakMap<PixiTileActor, Map<ActorAnimator.Channel, symbol>>();
	const canceledActors: PixiTileActor[] = [];
	const canceledChannels: Array<{
		readonly actor: PixiTileActor;
		readonly channel: ActorAnimator.Channel;
	}> = [];
	const canceledOwners: string[] = [];
	const writes: ActorAnimator.Write[] = [];
	const clearChannel = (actor: PixiTileActor, channel: ActorAnimator.Channel, token?: symbol) => {
		const channels = activeChannels.get(actor);
		if (channels === undefined) return;
		if (token !== undefined && channels.get(channel) !== token) return;
		channels.delete(channel);
		if (channels.size === 0) activeChannels.delete(actor);
	};
	return {
		animations,
		canceledActors,
		canceledChannels,
		canceledOwners,
		writes,
		animator: {
			animateFx: (animation) =>
				Effect.sync(() => {
					const token = Symbol();
					const channels =
						activeChannels.get(animation.actor) ??
						new Map<ActorAnimator.Channel, symbol>();
					channels.set(animation.channel, token);
					activeChannels.set(animation.actor, channels);
					animations.push({
						...animation,
						onCancelFn: () => {
							clearChannel(animation.actor, animation.channel, token);
							animation.onCancelFn?.();
						},
						onCompleteFn: () => {
							clearChannel(animation.actor, animation.channel, token);
							animation.onCompleteFn?.();
						},
					});
				}),
			cancelActorFx: (actor) =>
				Effect.sync(() => {
					activeChannels.delete(actor);
					canceledActors.push(actor);
				}),
			cancelChannelFx: (actor, channel) =>
				Effect.sync(() => {
					clearChannel(actor, channel);
					canceledChannels.push({
						actor,
						channel,
					});
				}),
			cancelFx: (ownerKey) =>
				Effect.sync(() => {
					canceledOwners.push(ownerKey);
				}),
			closeFx: Effect.void,
			isChannelActiveFx: (actor, channel) =>
				Effect.sync(() => activeChannels.get(actor)?.has(channel) === true),
			setFx: (write) =>
				Effect.sync(() => {
					clearChannel(write.actor, write.channel);
					writes.push(write);
					// biome-ignore lint/plugin/no-switch: The fixture applies distinct imperative Pixi writes for each animation channel.
					switch (write.channel) {
						case "pose":
							write.actor.container.position.set(write.x, write.y);
							if (write.scale !== undefined)
								write.actor.container.scale.set(write.scale);
							break;
						case "lifecycle-opacity":
							write.actor.container.alpha = write.alpha;
							break;
					}
				}),
		} satisfies ActorAnimator,
	};
};

export const createDrag = () => {
	const detached: PixiTileActor[] = [];
	const hoverClears: PixiTileActor[] = [];
	const requestRefresh = vi.fn();
	const refreshHover = vi.fn();
	const settledOriginGhosts: PixiTileActor[] = [];
	return {
		detached,
		hoverClears,
		requestRefresh,
		refreshHover,
		settledOriginGhosts,
		drag: {
			refreshAssistanceFx: Effect.void,
			prepareActorAssistanceFx: (_actor: PixiTileActor) => Effect.void,
			attachActorFx: () => Effect.void,
			cancelInteractionFx: Effect.void,
			clearHoverFx: (actor: PixiTileActor) =>
				Effect.sync(() => {
					hoverClears.push(actor);
				}),
			closeFx: Effect.void,
			detachActorFx: (actor: PixiTileActor) =>
				Effect.sync(() => {
					detached.push(actor);
					actor.dragging = false;
				}),
			requestRefreshFx: Effect.sync(requestRefresh),
			refreshHoverFx: Effect.sync(refreshHover),
			refreshHoverAtFx: () => Effect.void,
			refreshPointerFx: () => Effect.void,
			settleOriginGhostFx: (actor: PixiTileActor) =>
				Effect.sync(() => {
					settledOriginGhosts.push(actor);
				}),
			setInteractionBlockedFx: () => Effect.void,
		} satisfies MainDragController,
	};
};

const createPresentation = (animator: ActorAnimator) => {
	const appears: Parameters<PresentationRuntime["appearFx"]>[0][] = [];
	const disappears: Parameters<PresentationRuntime["disappearFx"]>[0][] = [];
	const crossfades: Parameters<PresentationRuntime["crossfadeFx"]>[0][] = [];
	const arrivals: Parameters<PresentationRuntime["arriveFromFx"]>[0][] = [];
	const travels: Parameters<PresentationRuntime["travelFx"]>[0][] = [];
	const traveling = new Set<PixiTileActor>();
	const activeArrivals = new Set<PixiTileActor>();
	const cancelActorFx = (actor: PixiTileActor) =>
		Effect.gen(function* () {
			if (traveling.delete(actor)) yield* animator.cancelChannelFx(actor, "pose");
			if (activeArrivals.delete(actor)) actor.container.eventMode = "static";
		});
	return {
		appears,
		disappears,
		crossfades,
		arrivals,
		travels,
		presentation: {
			arriveFromFx: (props) =>
				Effect.sync(() => {
					activeArrivals.add(props.actor);
					props.actor.container.eventMode = "none";
					arrivals.push({
						...props,
						onCompleteFn: () => {
							activeArrivals.delete(props.actor);
							props.onCompleteFn?.();
						},
					});
					props.actor.container.position.set(props.origin.x, props.origin.y);
				}),
			appearFx: (props) =>
				Effect.sync(() => {
					appears.push(props);
				}),
			disappearFx: (props) =>
				Effect.sync(() => {
					disappears.push(props);
				}),
			crossfadeArtworkFx: ({ onCompleteFn }) => Effect.sync(onCompleteFn),
			crossfadeFx: (props) =>
				Effect.sync(() => {
					crossfades.push(props);
				}),
			travelFx: (props) =>
				Effect.gen(function* () {
					travels.push(props);
					traveling.add(props.actor);
					yield* animator.animateFx({
						actor: props.actor,
						channel: "pose",
						durationMs: 180,
						toX: props.target.x,
						toY: props.target.y,
					});
				}),
			isTravelingFx: (actor) =>
				Effect.sync(() => traveling.has(actor) || activeArrivals.has(actor)),
			cancelActorFx,
			isSettledFx: Effect.succeed(true),
			cancelAllFx: Effect.gen(function* () {
				for (const actor of new Set([
					...traveling,
					...activeArrivals,
				]))
					yield* cancelActorFx(actor);
			}),
			closeFx: Effect.void,
		} satisfies PresentationRuntime,
	};
};

export const createReconcilerHarness = ({
	actor,
	pose = {
		size: 80,
		x: 40,
		y: 60,
	},
	readPose = true,
}: {
	readonly actor: PixiTileActor;
	readonly pose?: {
		readonly size: number;
		readonly x: number;
		readonly y: number;
	};
	readonly readPose?: boolean;
}) => {
	const { actors, canonicalItems, store } = createActorStore(actor);
	const animatorHarness = createAnimator();
	const dragHarness = createDrag();
	const presentationHarness = createPresentation(animatorHarness.animator);
	const invalidate = vi.fn();
	const layer = new Container();
	const transientActorLayer = new Container();
	const surface = {
		lightingContainer: new Container(),
		bloomContainer: new Container(),
		readGeometryFn: () => ({
			width: 3,
			height: 3,
			mask: [],
		}),
		readLayoutFn: () => ({
			kind: "board",
			cellSize: 512,
			columns: 3,
			rows: 3,
			width: 1536,
			height: 1536,
			x: 0,
			y: 0,
		}),
		foregroundLayer: new RenderLayer(),
		glowLayer: new RenderLayer(),
		occlusionLayer: new RenderLayer(),

		closeFx: Effect.void,
		readBoardPoseFx: (_location: TileActorItem["location"]) =>
			Effect.succeed(
				readPose
					? {
							layer,
							...pose,
						}
					: null,
			),
		readActorPoseFx: () =>
			Effect.succeed(
				readPose
					? {
							layer,
							...pose,
						}
					: null,
			),
		readTargetFactsFx: () => Effect.die("Unexpected drop target read."),
		renderDropFeedbackFx: () => Effect.void,
		redrawFx: Effect.void,
		setPaletteFx: () => Effect.void,
		setBoardFx: () => Effect.void,
		transientActorLayer,
	} satisfies MainSurface;
	const dropPresentation = Effect.runSync(createDropPresentationFx());
	const canvas = Object.assign(new EventTarget(), {
		isConnected: true,
	});
	// Only media hydration is mocked; the reconciler receives semantic frames directly.
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Media hydration is mocked and this scene fixture admits no session operations.
	const game = {} as GameEngine;
	const reconciler = Effect.runSync(
		createMainReconcilerFx({
			application: {
				app: {
					canvas,
					screen: {
						width: 1280,
						height: 720,
					},
				},
				stage: {
					scale: {
						x: 1,
					},
				},
				frames: {
					invalidateFx: Effect.sync(invalidate),
					flushFx: Effect.void,
				},
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: The harness supplies canvas geometry, stage scale and frame invalidation; a live Pixi Application requires renderer initialization.
			} as unknown as PixiApplicationOwner,
			drag: dragHarness.drag,
			game,
			readPaletteFn: (): PixiScenePalette => ({
				accent: 0,
				danger: 0,
				line: 0,
				overlay: 0x231c2d,
				overlayForeground: 0,
			}),
			textures: {
				acquireMaterialFn: () => ({
					releaseFn: () => {},
					textureFx: Effect.die("Unexpected material texture load."),
					shadowTextureFx: Effect.die("Unexpected shadow load."),
					occlusionTextureFx: Effect.die("Unexpected contact-shadow load."),
				}),
				acquireFn: () => ({
					releaseFn: () => {},
					textureFx: Effect.die("Unexpected texture load."),
					shadowTextureFx: Effect.die("Unexpected shadow load."),
					occlusionTextureFx: Effect.die("Unexpected contact-shadow load."),
				}),
				closeFx: Effect.void,
			} satisfies TextureStore,
		}).pipe(
			Effect.provideService(MainActorStore, store),
			Effect.provideService(ActorAnimator, animatorHarness.animator),
			Effect.provideService(PresentationRuntime, presentationHarness.presentation),
			Effect.provideService(MainSurface, surface),
		),
	);
	return {
		...animatorHarness,
		...dragHarness,
		...presentationHarness,
		actors,
		canonicalItems,
		canvas,
		dropPresentation,
		invalidate,
		layer,
		reconciler,
		store,
		surface,
		transientActorLayer,
	};
};

const committedTransition = (
	sequence: number,
	events: CommittedTransitionSchema.Type["events"] = [],
	runtimes?: {
		readonly previousItems: CommittedTransitionSchema.Type["runtime"]["items"];
		readonly items: CommittedTransitionSchema.Type["runtime"]["items"];
	},
) =>
	({
		events,
		previousRuntime: {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			defaultProductionByOwnerItemId: {},
			items:
				runtimes?.previousItems ??
				Array.from(visibleItems.values(), (item) => createRuntimeItem(item)),
			jobs: [],
			jobQueue: [],
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
		},
		runtime: {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			defaultProductionByOwnerItemId: {},
			items: runtimes?.items ?? [],
			jobs: [],
			jobQueue: [],
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
		},
		sequence,
	}) satisfies CommittedTransitionSchema.Type;

const actorValue = (item: TileActorItem): GameViewSchema.Actor => ({
	id: item.id,
	revision: item.revision,
	itemUid: item.itemUid,
	position: item.location.position,
	materialUid: item.material.definition.uid,
	running: item.running,
	shortcutAvailable: item.shortcutAvailable,
	progressRatio: item.progressRatio,
	badgeCount: item.badgeCount,
});
export const transition = (...args: Parameters<typeof committedTransition>): GameSceneFrame => {
	const committed = committedTransition(...args);
	const previousItems = committed.previousRuntime?.items ?? [];
	const board: GameViewSchema.Board = {
		boardEpoch: 1,
		navigationNotice: null,
		space: boardLocation.space,
		spaceUid: "home",
		actors: projectionState.main.map(actorValue),
		deliveries: committed.runtime.items.flatMap((item) => {
			const location = item.location;
			if (location.scope !== "delivery") return [];
			const destination =
				location.phase === "returning"
					? location.origin
					: (projectionState.main.find(
							(target) => target.id === location.target.ownerItemId,
						)?.location ?? null);
			return [
				{
					itemId: item.id,
					itemUid: item.item.uid,
					materialUid: item.item.artwork.materialUid,
					generation: location.generation,
					phase: location.phase,
					origin: location.origin,
					destination,
					targetItemId:
						location.phase === "outbound" ? location.target.ownerItemId : undefined,
				},
			];
		}),
		environment: {
			atmosphereUid: null,
			assignmentRevision: 0,
		},
	};
	const previous: GameViewSchema.Board = {
		...board,
		actors: previousItems.flatMap((item) =>
			item.location.scope === "board"
				? [
						{
							id: item.id,
							revision: item.revision,
							itemUid: item.item.uid,
							position: item.location.position,
							materialUid: item.item.artwork.materialUid,
							running: false,
							shortcutAvailable: false,
						},
					]
				: [],
		),
	};
	return {
		publicationId: committed.sequence,
		throughSequence: committed.sequence,
		simulationStep: 0,
		worldTime: 720,
		presentation: "continue",
		board,
		hints: projectGamePresentationHintsFn({
			facts: captureGamePresentationFactsFn({
				transition: committed,
			}).facts,
			previous,
			current: board,
		}),
	};
};

beforeEach(() => {
	projectionState.main = [];
	createdVisualState.created = [];
	visibleItems.clear();
});
