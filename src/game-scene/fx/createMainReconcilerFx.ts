import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";

import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readTileActorsFx } from "~/tile-presentation/fx/readTileActorsFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import { MainSurface } from "~/game-scene/service/MainSurface";
import type { ActorPose } from "~/game-scene/type/ActorPose";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

interface CreateMainReconcilerProps {
	readonly application: PixiApplicationOwner;
	readonly drag: MainDragController;
	readonly game: GameEngine;
	readonly readPaletteFn: () => PixiScenePalette;
	readonly readLightingFn: () => ArtworkShadowLighting;
	readonly textures: TextureStore;
}

interface MainReconciler {
	readonly hydrateFx: (
		transition: CommittedTransitionSchema.Type,
	) => Effect.Effect<void, never, never>;
	readonly reconcileFx: (
		transition: CommittedTransitionSchema.Type,
	) => Effect.Effect<void, never, never>;
	readonly boardArriveFx: (
		transition: CommittedTransitionSchema.Type,
	) => Effect.Effect<void, never, never>;
	readonly refreshVisualsFx: Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

interface MoveContact {
	readonly order: number;
	readonly targetId: string;
	readonly pose: ActorPose;
	readonly impactActor: PixiTileActor | undefined;
	readonly heldAtContact: boolean;
	readonly impactSlotKey: string | null;
}

/** Aligns visible centers even while an actor has a grab pivot or a scale. */
const readContactPoseFn = ({
	moving,
	target,
}: {
	readonly moving: PixiTileActor | null;
	readonly target: PixiTileActor | ActorPose;
}): PresentationRuntime.Target => {
	const scale = "container" in target ? target.container.scale.x : 1;
	const targetX = "container" in target ? target.container.x : target.x;
	const targetY = "container" in target ? target.container.y : target.y;
	const targetPivotX = "container" in target ? target.container.pivot.x : 0;
	const targetPivotY = "container" in target ? target.container.pivot.y : 0;
	const size = target.size * scale;

	return {
		size,
		x:
			targetX -
			targetPivotX * scale +
			((moving?.container.pivot.x ?? 0) * size) / Math.max(1, moving?.size ?? 1),
		y:
			targetY -
			targetPivotY * scale +
			((moving?.container.pivot.y ?? 0) * size) / Math.max(1, moving?.size ?? 1),
	};
};

/** Projects the current canonical Board into retained Pixi actors. Interaction owns held poses. */
export const createMainReconcilerFx = Effect.fn("createMainReconcilerFx")(function* ({
	application,
	drag,
	game,
	readPaletteFn,
	readLightingFn,
	textures,
}: CreateMainReconcilerProps) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const presentation = yield* PresentationRuntime;
	const surface = yield* MainSurface;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	let closed = false;
	let latestItems: readonly TileActorItem[] = [];
	// Engine commits can arrive during a flight; keep its visual impact pending across reconciles.
	const pendingMoveMergeTargets = new Map<string, number>();
	const pendingMoveMergeSources = new Set<string>();
	const pendingMoveContactsBySource = new Map<string, MoveContact[]>();
	const pendingMoveStarts = new Map<string, () => Effect.Effect<void, never, never>>();
	const pendingMoveSourceOrder = new Map<string, number>();
	const pendingMoveIncomingByTarget = new Map<string, Set<number>>();
	let nextMoveContactOrder = 0;
	const pendingTravel = new WeakMap<PixiTileActor, PixiTileActor | null>();

	const readSlotKeyFn = (item: TileActorItem) =>
		item.location.scope === "board"
			? `${item.location.space}:${item.location.position.x}:${item.location.position.y}`
			: null;
	const readItemsFn = (transition: CommittedTransitionSchema.Type) =>
		game.readOrThrowFn(
			readTileActorsFx({
				game,
				runtime: transition.runtime,
			}),
		);

	const updateActorFx = Effect.fn("MainReconciler.updateActorFx")(function* ({
		actor,
		item,
		pose,
	}: {
		readonly actor: PixiTileActor;
		readonly item: TileActorItem;
		readonly pose: ActorPose;
	}) {
		yield* updateTileActorFx({
			actor,
			animator,
			crossfadeArtworkFx: presentation.crossfadeArtworkFx,
			frames: application.frames,
			item,
			palette: readPaletteFn(),
			size: pose.size,
			textures,
		});
	});

	const createActorFx = Effect.fn("MainReconciler.createActorFx")(function* ({
		hidden,
		item,
		origin,
		pose,
	}: {
		readonly hidden: boolean;
		readonly item: TileActorItem;
		readonly origin?: PresentationRuntime.Target;
		readonly pose: ActorPose;
	}) {
		const actor = yield* createTileActorFx({
			effectLayers: surface.effectLayers,
			shadowLayer: surface.shadowLayer,
			foregroundLayer: surface.foregroundLayer,
			frames: application.frames,
			item,
			palette: readPaletteFn(),
			lighting: readLightingFn(),
			textures,
		});
		for (const exiting of [
			...actorStore.exitingActors,
		]) {
			if (exiting.item.id !== item.id) continue;
			yield* presentation.cancelActorFx(exiting);
			yield* animator.cancelActorFx(exiting);
			yield* actorStore.destroyExitingActorFx(exiting);
		}
		// Prepare the first drawable pose before publishing the actor to the scene.
		const initialPose = origin ?? pose;
		yield* animator.setFx({
			actor,
			channel: "lifecycle-opacity",
			alpha: hidden ? 0 : 1,
		});
		yield* animator.setFx({
			actor,
			channel: "pose",
			scale: initialPose.size / Math.max(1, pose.size),
			x: initialPose.x,
			y: initialPose.y,
		});
		yield* drag.attachActorFx(actor);
		yield* updateActorFx({
			actor,
			item,
			pose,
		});
		yield* drag.prepareActorAssistanceFx(actor);
		yield* actorStore.setActorFx(actor);
		(origin === undefined ? pose.layer : surface.transientActorLayer).addChild(actor.container);
		return actor;
	});

	const releaseActorFx = Effect.fn("MainReconciler.releaseActorFx")(function* (
		actor: PixiTileActor,
	) {
		if (actorStore.actors.get(actor.item.id) !== actor) return;
		pendingTravel.delete(actor);
		yield* drag.detachActorFx(actor);
		yield* presentation.cancelActorFx(actor);
		yield* animator.cancelActorFx(actor);
		yield* actorStore.releaseActorFx(actor.item.id);
	});

	const destroyReleasedActorFn = (actor: PixiTileActor) => {
		if (!actorStore.exitingActors.has(actor)) return;
		runSyncFn(actorStore.destroyExitingActorFx(actor));
	};
	const destroyReleasedActorFx = Effect.fn("MainReconciler.destroyReleasedActorFx")(function* (
		actor: PixiTileActor,
	) {
		yield* releaseActorFx(actor);
		yield* actorStore.destroyExitingActorFx(actor);
	});

	const placeActorFx = Effect.fn("MainReconciler.placeActorFx")(function* ({
		actor,
		item,
		pose,
		present,
		targetActor,
	}: {
		readonly actor: PixiTileActor;
		readonly item: TileActorItem;
		readonly pose: ActorPose;
		readonly present: boolean;
		readonly targetActor: PixiTileActor | undefined;
	}) {
		const moved = !isSameTileActorLocationFn(actor.item.location, item.location);
		const previousSize = actor.size * actor.container.scale.x;
		const poseChannelActive = yield* animator.isChannelActiveFx(actor, "pose");
		const traveling = yield* presentation.isTravelingFx(actor);
		const retargetTravel = present && moved && traveling;
		// A request owns position while artwork loads and between its animation phases too.
		const poseOwned = actor.dragging || ((poseChannelActive || traveling) && !retargetTravel);
		yield* updateActorFx({
			actor,
			item,
			pose,
		});
		if (poseOwned) {
			if (present && moved) pendingTravel.set(actor, targetActor ?? null);
			return;
		}
		const shouldTravel = (present && moved) || pendingTravel.has(actor);
		const flightTargetActor = pendingTravel.has(actor)
			? (pendingTravel.get(actor) ?? undefined)
			: targetActor;
		pendingTravel.delete(actor);
		if (shouldTravel) {
			yield* drag.clearHoverFx(actor);
			if (previousSize !== pose.size) {
				yield* animator.setFx({
					actor,
					channel: "pose",
					scale: previousSize / Math.max(1, pose.size),
					x: actor.container.x,
					y: actor.container.y,
				});
			}
			surface.transientActorLayer.addChild(actor.container);
			yield* presentation.travelFx({
				actor,
				target: readContactPoseFn({
					moving: actor,
					target: pose,
				}),
				readTargetFn: () => {
					if (actorStore.actors.get(item.id) !== actor) return null;
					const latest = runSyncFn(surface.readActorPoseFx(actor.item));
					if (latest === null) return null;
					if (
						flightTargetActor !== undefined &&
						flightTargetActor !== actor &&
						!flightTargetActor.container.destroyed &&
						flightTargetActor.dragging
					) {
						return readContactPoseFn({
							moving: actor,
							target: flightTargetActor,
						});
					}
					return readContactPoseFn({
						moving: actor,
						target: latest,
					});
				},
				onCompleteFn: () => {
					if (actorStore.actors.get(item.id) !== actor || actor.container.destroyed)
						return;
					const latest = runSyncFn(surface.readActorPoseFx(actor.item));
					if (latest !== null) latest.layer.addChild(actor.container);
					runSyncFn(drag.settleOriginGhostFx(actor));
					runSyncFn(drag.refreshHoverFx);
				},
			});
			return;
		}
		if (actor.container.parent !== pose.layer) pose.layer.addChild(actor.container);
		if (
			actor.container.x !== pose.x ||
			actor.container.y !== pose.y ||
			actor.container.scale.x !== 1
		) {
			yield* animator.setFx({
				actor,
				channel: "pose",
				scale: 1,
				x: pose.x,
				y: pose.y,
			});
		}
		yield* drag.settleOriginGhostFx(actor);
	});

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Reconciliation orders canonical replacement, event origins, move contacts, departures, and arrivals in one temporal scene transaction.
	const reconcileTransitionFx = Effect.fn("MainReconciler.reconcileTransitionFx")(function* ({
		present,
		transition,
	}: {
		readonly present: boolean;
		readonly transition: CommittedTransitionSchema.Type;
	}) {
		if (closed) return;
		const nextItems = readItemsFn(transition);
		latestItems = nextItems;
		if (!present) {
			pendingMoveMergeTargets.clear();
			pendingMoveMergeSources.clear();
			pendingMoveContactsBySource.clear();
			pendingMoveStarts.clear();
			pendingMoveSourceOrder.clear();
			pendingMoveIncomingByTarget.clear();
		}
		yield* actorStore.replaceCanonicalItemsFx(nextItems);
		yield* drag.refreshAssistanceFx;
		const nextById = new Map(
			nextItems.map(
				(item) =>
					[
						item.id,
						item,
					] as const,
			),
		);
		const inputTargetBySource = new Map<string, string>();
		const moveMergeTargetsBySource = new Map<
			string,
			{
				readonly order: number;
				readonly targetId: string;
				readonly targetLocation?: BoardLocationSchema.Type;
			}[]
		>();
		const spawnOriginByItem = new Map<
			string,
			{
				readonly actor: PixiTileActor;
				readonly pose: PresentationRuntime.Target;
			}
		>();
		const popAtDestination = new Set<string>();
		if (present) {
			const previousById = new Map(
				(transition.previousRuntime?.items ?? []).map((item) => [
					item.id,
					item,
				]),
			);
			for (const item of transition.runtime.items) {
				if (item.location.scope !== "delivery" || item.location.phase !== "outbound")
					continue;
				const previous = previousById.get(item.id);
				const actor = actorStore.actors.get(item.id);
				const owner = nextById.get(item.location.target.ownerItemId);
				if (
					previous?.location.scope !== "board" ||
					actor === undefined ||
					owner?.location.scope !== "board"
				)
					continue;
				if (previous.item.uid !== item.item.uid || actor.item.itemUid !== item.item.uid)
					continue;
				if (
					!isSameTileActorLocationFn(previous.location, item.location.origin) ||
					!isSameTileActorLocationFn(actor.item.location, previous.location) ||
					owner.location.space !== previous.location.space
				)
					continue;
				inputTargetBySource.set(item.id, owner.id);
			}
			for (const event of transition.events) {
				if (event.type === GameEventEnumSchema.enum.ItemMerged && event.via === "move") {
					const targets = moveMergeTargetsBySource.get(event.sourceItemId) ?? [];
					targets.push({
						order: nextMoveContactOrder++,
						targetId: event.targetItemId,
						targetLocation: event.targetLocation,
					});
					moveMergeTargetsBySource.set(event.sourceItemId, targets);
				}
				if (
					event.type === GameEventEnumSchema.enum.ItemSpawned ||
					event.type === GameEventEnumSchema.enum.ItemPlaced
				) {
					const item = nextById.get(event.itemId);
					const origin = actorStore.actors.get(event.originItemId);
					if (
						item === undefined ||
						item.itemUid !== event.itemUid ||
						!isSameTileActorLocationFn(item.location, event.location) ||
						actorStore.actors.has(item.id)
					)
						continue;
					if (
						origin === undefined ||
						origin.item.location.space !== item.location.space
					) {
						popAtDestination.add(item.id);
						continue;
					}
					// A departing owner still anchors its outputs; its own slot keeps the replacement crossfade.
					if (
						!nextById.has(event.originItemId) &&
						isSameTileActorLocationFn(origin.item.location, item.location)
					)
						continue;
					spawnOriginByItem.set(item.id, {
						actor: origin,
						pose: readContactPoseFn({
							moving: null,
							target: origin,
						}),
					});
				}
			}
		}
		const priorBySlot = new Map<string, PixiTileActor>();
		const departures: PixiTileActor[] = [];
		for (const actor of actorStore.actors.values()) {
			const key = readSlotKeyFn(actor.item);
			if (key !== null) priorBySlot.set(key, actor);
			const next = nextById.get(actor.item.id);
			if (
				next === undefined ||
				(actor.item.location.scope === "board" &&
					(next.location.scope !== "board" ||
						actor.item.location.space !== next.location.space))
			)
				departures.push(actor);
		}
		const departureBySlot = new Map(
			departures.flatMap((actor) => {
				const key = readSlotKeyFn(actor.item);
				return key === null
					? []
					: [
							[
								key,
								actor,
							] as const,
						];
			}),
		);
		const replacementById = new Map(
			present
				? nextItems.flatMap((item) => {
						if (actorStore.actors.has(item.id)) return [];
						if (popAtDestination.has(item.id)) return [];
						const key = readSlotKeyFn(item);
						const outgoing = key === null ? undefined : departureBySlot.get(key);
						const origin = spawnOriginByItem.get(item.id);
						return outgoing === undefined ||
							outgoing.item.id === item.id ||
							(origin !== undefined && origin.actor !== outgoing) ||
							inputTargetBySource.has(outgoing.item.id)
							? []
							: [
									[
										item.id,
										outgoing,
									] as const,
								];
					})
				: [],
		);
		const paired = new Set(replacementById.values());
		// Source contact must be scheduled before a removed target can leave the scene.
		departures.sort(
			(left, right) =>
				Number(moveMergeTargetsBySource.has(right.item.id)) -
				Number(moveMergeTargetsBySource.has(left.item.id)),
		);
		const contactsBySource = new Map<string, MoveContact[]>();
		const freshMoveSources = new Set<string>();
		if (present) {
			for (const [sourceId, targets] of moveMergeTargetsBySource) {
				if (actorStore.actors.get(sourceId) === undefined) continue;
				const existing = pendingMoveContactsBySource.get(sourceId);
				const contacts: MoveContact[] = existing ?? [];
				for (const { order, targetId, targetLocation } of targets) {
					const target = transition.previousRuntime?.items.find(
						(item) => item.id === targetId,
					);
					const location =
						target?.location.scope === "board" ? target.location : targetLocation;
					const pose =
						location !== undefined ? yield* surface.readBoardPoseFx(location) : null;
					if (pose === null) continue;
					const impactActor = actorStore.actors.get(targetId);
					contacts.push({
						order,
						targetId,
						pose,
						impactActor,
						heldAtContact: impactActor?.dragging ?? false,
						impactSlotKey:
							impactActor === undefined ? null : readSlotKeyFn(impactActor.item),
					});
					const incoming = pendingMoveIncomingByTarget.get(targetId) ?? new Set();
					incoming.add(order);
					pendingMoveIncomingByTarget.set(targetId, incoming);
					pendingMoveMergeTargets.set(
						targetId,
						(pendingMoveMergeTargets.get(targetId) ?? 0) + 1,
					);
				}
				if (contacts.length === 0) continue;
				contactsBySource.set(sourceId, contacts);
				if (existing === undefined) {
					pendingMoveContactsBySource.set(sourceId, contacts);
					pendingMoveSourceOrder.set(sourceId, contacts[0]!.order);
					pendingMoveMergeSources.add(sourceId);
					freshMoveSources.add(sourceId);
				}
			}
		}
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Contact settlement must release one ordered claim before selecting target update, crossfade, or disappearance.
		const settleMoveContactFx = Effect.fn("MainReconciler.settleMoveContactFx")(function* ({
			order,
			targetId,
			impactActor,
			impactSlotKey,
		}: MoveContact) {
			const incomingOrders = pendingMoveIncomingByTarget.get(targetId);
			incomingOrders?.delete(order);
			if (incomingOrders?.size === 0) pendingMoveIncomingByTarget.delete(targetId);
			const pending = pendingMoveMergeTargets.get(targetId);
			if (pending !== undefined && pending > 1) {
				pendingMoveMergeTargets.set(targetId, pending - 1);
				return;
			}
			pendingMoveMergeTargets.delete(targetId);
			if (closed || pending !== 1) return;
			// A target that is also an outgoing source must remain visible for its own flight.
			if (pendingMoveContactsBySource.has(targetId)) return;
			const targetActor = actorStore.actors.get(targetId);
			const nextTarget = latestItems.find((item) => item.id === targetId);
			if (
				impactActor === undefined &&
				targetActor === undefined &&
				nextTarget !== undefined
			) {
				const targetPose = yield* surface.readActorPoseFx(nextTarget);
				if (targetPose !== null) {
					const created = yield* createActorFx({
						hidden: true,
						item: nextTarget,
						pose: targetPose,
					});
					yield* presentation.appearFx({
						actor: created,
					});
				}
				return;
			}
			// biome-ignore lint/plugin/review-if-heavy-block: These guards are sequential contact lifecycle checks, not variants of one value decision.
			if (targetActor === undefined || targetActor !== impactActor) return;
			if (nextTarget !== undefined) {
				const targetPose = yield* surface.readActorPoseFx(nextTarget);
				if (targetPose !== null)
					yield* placeActorFx({
						actor: targetActor,
						item: nextTarget,
						pose: targetPose,
						present: true,
						targetActor: undefined,
					});
				return;
			}
			const incoming =
				impactSlotKey === null
					? undefined
					: latestItems.find(
							(item) =>
								readSlotKeyFn(item) === impactSlotKey &&
								actorStore.actors.get(item.id) === undefined,
						);
			const incomingPose =
				incoming === undefined ? null : yield* surface.readActorPoseFx(incoming);
			if (incoming !== undefined && incomingPose !== null) {
				const created = yield* createActorFx({
					hidden: true,
					item: incoming,
					pose: incomingPose,
				});
				yield* releaseActorFx(targetActor);
				yield* presentation.crossfadeFx({
					incoming: created,
					outgoing: targetActor,
					onCompleteFn: () => destroyReleasedActorFn(targetActor),
				});
			} else {
				yield* releaseActorFx(targetActor);
				yield* presentation.disappearFx({
					actor: targetActor,
					onCompleteFn: () => destroyReleasedActorFn(targetActor),
				});
			}
		});
		const finishMoveSourceFx = Effect.fn("MainReconciler.finishMoveSourceFx")(function* (
			actor: PixiTileActor,
		) {
			pendingMoveContactsBySource.delete(actor.item.id);
			pendingMoveStarts.delete(actor.item.id);
			pendingMoveSourceOrder.delete(actor.item.id);
			pendingMoveMergeSources.delete(actor.item.id);
			if (closed || actor.container.destroyed) return;
			const latestSource = latestItems.find((item) => item.id === actor.item.id);
			if (actorStore.actors.get(actor.item.id) === actor && latestSource !== undefined) {
				const pose = yield* surface.readActorPoseFx(latestSource);
				if (pose !== null) {
					yield* updateActorFx({
						actor,
						item: latestSource,
						pose,
					});
					yield* drag.clearHoverFx(actor);
					surface.transientActorLayer.addChild(actor.container);
					yield* presentation.travelFx({
						actor,
						target: readContactPoseFn({
							moving: actor,
							target: pose,
						}),
						readTargetFn: () => {
							if (actorStore.actors.get(actor.item.id) !== actor) return null;
							const current = latestItems.find((item) => item.id === actor.item.id);
							const latestPose =
								current === undefined
									? null
									: runSyncFn(surface.readActorPoseFx(current));
							return latestPose === null
								? null
								: readContactPoseFn({
										moving: actor,
										target: latestPose,
									});
						},
						onCompleteFn: () => {
							if (actorStore.actors.get(actor.item.id) !== actor) return;
							const latestPose = runSyncFn(surface.readActorPoseFx(actor.item));
							if (latestPose !== null) latestPose.layer.addChild(actor.container);
							runSyncFn(drag.settleOriginGhostFx(actor));
							runSyncFn(drag.refreshHoverFx);
						},
					});
					return;
				}
			}
			yield* releaseActorFx(actor);
			yield* presentation.disappearFx({
				actor,
				onCompleteFn: () => destroyReleasedActorFn(actor),
			});
		});
		const startMoveContactFx: (
			actor: PixiTileActor,
			contacts: readonly MoveContact[],
			index: number,
		) => Effect.Effect<void, never, never> = (actor, contacts, index) =>
			Effect.gen(function* () {
				const contact = contacts[index];
				if (contact === undefined) return;
				surface.transientActorLayer.addChild(actor.container);
				yield* presentation.travelFx({
					actor,
					target: readContactPoseFn({
						moving: actor,
						target: contact.pose,
					}),
					readTargetFn: () => {
						const current = actorStore.actors.get(contact.targetId);
						return readContactPoseFn({
							moving: actor,
							target:
								current === undefined ||
								current.container.destroyed ||
								contact.heldAtContact ||
								current.dragging
									? contact.pose
									: current,
						});
					},
					onCompleteFn: () => {
						runSyncFn(
							Effect.gen(function* () {
								yield* settleMoveContactFx(contact);
								const startFx = pendingMoveStarts.get(contact.targetId);
								if (startFx !== undefined) yield* startFx();
								if (index + 1 < contacts.length)
									yield* startMoveContactFx(actor, contacts, index + 1);
								else yield* finishMoveSourceFx(actor);
							}),
						);
					},
				});
			});
		const startedMoveSources = new Set<string>();
		const departureActors = new Set(departures);
		const startPendingSourceFx = Effect.fn("MainReconciler.startPendingSourceFx")(function* (
			sourceId: string,
		) {
			const sourceOrder = pendingMoveSourceOrder.get(sourceId) ?? Infinity;
			const earlierIncoming = [
				...(pendingMoveIncomingByTarget.get(sourceId) ?? []),
			].some((order) => order < sourceOrder);
			if (
				!freshMoveSources.has(sourceId) ||
				startedMoveSources.has(sourceId) ||
				earlierIncoming
			)
				return;
			const contacts = contactsBySource.get(sourceId);
			const actor = actorStore.actors.get(sourceId);
			if (contacts === undefined || actor === undefined) return;
			startedMoveSources.add(sourceId);
			pendingMoveStarts.delete(sourceId);
			if (departureActors.has(actor)) yield* releaseActorFx(actor);
			yield* startMoveContactFx(actor, contacts, 0);
		});
		for (const sourceId of freshMoveSources)
			pendingMoveStarts.set(sourceId, () => startPendingSourceFx(sourceId));
		const inputDepartures: {
			actor: PixiTileActor;
			targetId: string;
		}[] = [];
		for (const actor of departures) {
			const contacts = contactsBySource.get(actor.item.id);
			if (pendingMoveMergeSources.has(actor.item.id) && !freshMoveSources.has(actor.item.id))
				continue;
			if (contacts !== undefined) {
				yield* startPendingSourceFx(actor.item.id);
				continue;
			}
			if (pendingMoveMergeTargets.has(actor.item.id) && contacts === undefined) {
				// Canonical removal ends a held gesture even while contact presentation retains its actor.
				if (actor.dragging) yield* drag.detachActorFx(actor);
				continue;
			}
			yield* releaseActorFx(actor);
			const inputTarget = inputTargetBySource.get(actor.item.id);
			if (inputTarget !== undefined) {
				inputDepartures.push({
					actor,
					targetId: inputTarget,
				});
			} else if (!present || !paired.has(actor)) {
				if (present) {
					yield* presentation.disappearFx({
						actor,
						onCompleteFn: () => destroyReleasedActorFn(actor),
					});
				} else yield* actorStore.destroyExitingActorFx(actor);
			}
		}
		for (const [sourceId, contacts] of contactsBySource) {
			if (!freshMoveSources.has(sourceId)) continue;
			if (contacts.length > 0) yield* startPendingSourceFx(sourceId);
		}
		for (const item of nextItems) {
			if (pendingMoveMergeSources.has(item.id)) continue;
			if (
				pendingMoveMergeTargets.has(item.id) &&
				!contactsBySource.has(item.id) &&
				!actorStore.actors.get(item.id)?.dragging
			)
				continue;
			const pose = yield* surface.readActorPoseFx(item);
			if (pose === null) {
				const actor = actorStore.actors.get(item.id);
				if (actor !== undefined) yield* destroyReleasedActorFx(actor);
				continue;
			}
			const actor = actorStore.actors.get(item.id);
			if (actor === undefined) {
				const outgoing = present ? replacementById.get(item.id) : undefined;
				if (
					outgoing !== undefined &&
					pendingMoveMergeTargets.has(outgoing.item.id) &&
					!contactsBySource.has(outgoing.item.id)
				)
					continue;
				const origin =
					present && outgoing === undefined ? spawnOriginByItem.get(item.id) : undefined;
				const created = yield* createActorFx({
					hidden: present,
					item,
					origin: origin?.pose,
					pose,
				});
				if (present) {
					if (outgoing === undefined) {
						if (origin !== undefined) {
							yield* presentation.arriveFromFx({
								actor: created,
								origin: origin.pose,
								target: pose,
								readTargetFn: () =>
									actorStore.actors.get(item.id) === created
										? runSyncFn(surface.readActorPoseFx(created.item))
										: null,
								onCompleteFn: () => {
									if (
										actorStore.actors.get(item.id) !== created ||
										created.container.destroyed
									)
										return;
									const latest = runSyncFn(surface.readActorPoseFx(created.item));
									if (latest !== null) latest.layer.addChild(created.container);
									runSyncFn(drag.refreshHoverFx);
								},
							});
						} else
							yield* presentation.appearFx({
								actor: created,
							});
					} else {
						yield* presentation.crossfadeFx({
							incoming: created,
							outgoing,
							onCompleteFn: () => destroyReleasedActorFn(outgoing),
						});
					}
				}
				continue;
			}
			const key = readSlotKeyFn(item);
			yield* placeActorFx({
				actor,
				item,
				pose,
				present,
				targetActor: key === null ? undefined : priorBySlot.get(key),
			});
		}
		for (const { actor, targetId } of inputDepartures) {
			const target = actorStore.actors.get(targetId);
			if (target === undefined) {
				yield* actorStore.destroyExitingActorFx(actor);
				continue;
			}
			const targetPose = yield* surface.readActorPoseFx(target.item);
			if (targetPose === null) {
				yield* actorStore.destroyExitingActorFx(actor);
				continue;
			}
			surface.transientActorLayer.addChild(actor.container);
			yield* presentation.travelFx({
				actor,
				target: readContactPoseFn({
					moving: actor,
					target: targetPose,
				}),
				readTargetFn: () => {
					const live = actorStore.actors.get(targetId);
					if (live === undefined || live.container.destroyed) return null;
					const canonical = runSyncFn(surface.readActorPoseFx(live.item));
					if (canonical === null) return null;
					return readContactPoseFn({
						moving: actor,
						target: live.dragging ? live : canonical,
					});
				},
				onCompleteFn: () => {
					if (!actorStore.exitingActors.has(actor)) return;
					runSyncFn(
						presentation.disappearFx({
							actor,
							onCompleteFn: () => destroyReleasedActorFn(actor),
						}),
					);
				},
			});
		}
		yield* drag.requestRefreshFx;
		yield* drag.refreshHoverFx;
	});

	const boardArriveFx = Effect.fn("MainReconciler.boardArriveFx")(function* (
		transition: CommittedTransitionSchema.Type,
	) {
		if (closed) return;
		pendingMoveMergeTargets.clear();
		pendingMoveMergeSources.clear();
		pendingMoveContactsBySource.clear();
		pendingMoveStarts.clear();
		pendingMoveSourceOrder.clear();
		pendingMoveIncomingByTarget.clear();
		for (const actor of [
			...actorStore.actors.values(),
		])
			yield* destroyReleasedActorFx(actor);
		for (const actor of [
			...actorStore.exitingActors,
		]) {
			yield* presentation.cancelActorFx(actor);
			yield* animator.cancelActorFx(actor);
			yield* actorStore.destroyExitingActorFx(actor);
		}
		const items = readItemsFn(transition);
		latestItems = items;
		yield* actorStore.replaceCanonicalItemsFx(items);
		yield* drag.refreshAssistanceFx;
		for (const item of items) {
			const pose = yield* surface.readActorPoseFx(item);
			if (pose === null) continue;
			yield* createActorFx({
				hidden: false,
				item,
				pose,
			});
		}
		yield* drag.requestRefreshFx;
	});

	const refreshVisualsFx = Effect.gen(function* () {
		if (closed) return;
		for (const actor of actorStore.actors.values()) {
			const pose = yield* surface.readActorPoseFx(actor.item);
			if (pose === null) continue;
			yield* updateTileActorFx({
				actor,
				animator,
				crossfadeArtworkFx: presentation.crossfadeArtworkFx,
				frames: application.frames,
				item: actor.item,
				palette: readPaletteFn(),
				size: pose.size,
				textures,
			});
		}
	});

	const locateFx = Effect.fn("MainReconciler.locateFx")(function* (
		query: LocateRequestSchema.Type,
	) {
		const canvas = application.app.canvas;
		if (closed || !canvas.isConnected) return null;
		const runtime = game.getTransitionSnapshotFn().runtime;
		if (
			runtime.currentSpace !== query.space ||
			runtime.templateUidBySpace[query.space] !== query.templateUid
		)
			return null;
		let selected:
			| {
					readonly actor: PixiTileActor;
					readonly item: TileActorItem;
			  }
			| undefined;
		let nearest = Number.POSITIVE_INFINITY;
		for (const item of actorStore.canonicalItems.values()) {
			if (
				item.itemUid !== query.itemUid ||
				item.location.space !== query.space ||
				(query.itemId !== undefined && item.id !== query.itemId)
			)
				continue;
			const actor = actorStore.actors.get(item.id);
			if (
				actor === undefined ||
				actor.container.destroyed ||
				!actor.container.isRenderable ||
				actor.container.globalDisplayStatus !== 7 ||
				actor.item.itemUid !== item.itemUid ||
				actor.currentVisual.item.itemUid !== item.itemUid ||
				actor.currentVisual.textureState !== "ready"
			)
				continue;
			const distance =
				(item.location.position.x + 0.5 - query.near.x) ** 2 +
				(item.location.position.y + 0.5 - query.near.y) ** 2;
			if (distance < nearest) {
				selected = {
					actor,
					item,
				};
				nearest = distance;
			}
		}
		if (selected === undefined) return null;
		const { actor, item } = selected;
		const point = actor.container.toGlobal({
			x: actor.size / 2,
			y: actor.size / 2,
		});
		return {
			itemId: item.id,
			itemUid: item.itemUid,
			x: point.x / application.app.screen.width,
			y: point.y / application.app.screen.height,
			cell: {
				...item.location.position,
			},
			moving:
				(yield* presentation.isTravelingFx(actor)) ||
				(yield* animator.isChannelActiveFx(actor, "pose")),
		} satisfies LocatedItemSchema.Type;
	});
	const locateFn = (event: Event) => {
		if (!(event instanceof CustomEvent)) return;
		const detail: unknown = event.detail;
		const query = LocateRequestSchema.safeParse(detail);
		if (query.success) query.data.replyFn(runSyncFn(locateFx(query.data)));
	};
	application.app.canvas.addEventListener(LocateEvent, locateFn);

	return {
		hydrateFx: (transition) =>
			reconcileTransitionFx({
				present: false,
				transition,
			}),
		reconcileFx: (transition) =>
			reconcileTransitionFx({
				present: true,
				transition,
			}),
		boardArriveFx,
		refreshVisualsFx,
		closeFx: Effect.sync(() => {
			closed = true;
			application.app.canvas.removeEventListener(LocateEvent, locateFn);
			pendingMoveMergeTargets.clear();
			pendingMoveMergeSources.clear();
			pendingMoveContactsBySource.clear();
			pendingMoveStarts.clear();
			pendingMoveSourceOrder.clear();
			pendingMoveIncomingByTarget.clear();
		}),
	} satisfies MainReconciler;
});
