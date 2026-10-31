import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { Effect } from "effect";
import { match } from "ts-pattern";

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

interface CreateMainReconcilerProps {
	readonly application: PixiApplicationOwner;
	readonly drag: MainDragController;
	readonly game: GameEngine;
	readonly readPaletteFn: () => PixiScenePalette;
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

interface ContactTarget {
	readonly targetId: string;
	readonly impactActor: PixiTileActor | undefined;
	readonly impactSlotKey: string | null;
}

interface MoveContact extends ContactTarget {
	readonly order: number;
	readonly pose: ActorPose;
	readonly heldAtContact: boolean;
}

interface PendingMoveSource {
	readonly actor: PixiTileActor;
	readonly contacts: MoveContact[];
	active: MoveContact | undefined;
}

interface DeliveryFlight {
	readonly actor: PixiTileActor;
	readonly order: number;
	readonly generation: number;
	readonly phase: "outbound" | "returning";
	readonly destination: BoardLocationSchema.Type;
	target: ContactTarget | undefined;
	started: boolean;
	arrived: boolean;
}

const hasPendingTargetFn = (
	incoming: ReadonlyMap<number, MoveContact> | undefined,
	deliveries: ReadonlyMap<string, DeliveryFlight>,
	actor: PixiTileActor | undefined,
	beforeOrder = Infinity,
) =>
	[
		...(incoming?.values() ?? []),
	].some((contact) => contact.order < beforeOrder && contact.impactActor === actor) ||
	(actor !== undefined &&
		[
			...deliveries.values(),
		].some((flight) => flight.order < beforeOrder && flight.target?.impactActor === actor));

/** Aligns visible centers even while an actor has a grab pivot or a scale. */
const readContactPoseFn = ({
	moving,
	target,
}: {
	readonly moving: PixiTileActor | null;
	readonly target: PixiTileActor | ActorPose;
}): PresentationRuntime.Target => {
	// Travel reads this every frame; a native guard avoids matcher allocations in the pose hot path.
	const actorTarget = "container" in target;
	const scale = actorTarget ? target.container.scale.x : 1;
	const targetX = actorTarget ? target.container.x : target.x;
	const targetY = actorTarget ? target.container.y : target.y;
	const targetPivotX = actorTarget ? target.container.pivot.x : 0;
	const targetPivotY = actorTarget ? target.container.pivot.y : 0;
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
	let latestTransition: CommittedTransitionSchema.Type | undefined;
	// Engine commits can arrive during a flight; keep its visual impact pending across reconciles.
	const pendingMoveMergeSources = new Set<string>();
	const pendingMoveContactsBySource = new Map<string, PendingMoveSource>();
	const pendingMoveStarts = new Map<string, () => Effect.Effect<void, never, never>>();
	const pendingMoveSourceOrder = new Map<string, number>();
	const pendingMoveIncomingByTarget = new Map<string, Map<number, MoveContact>>();
	const pendingDeliveries = new Map<string, DeliveryFlight>();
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

	const updateActorFx = Effect.fnUntraced(function* ({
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
		for (const exiting of [
			...actorStore.exitingActors,
		]) {
			if (exiting.item.id === item.id) yield* destroyReleasedActorFx(exiting);
		}
		// Contact retirement can synchronously admit this same canonical replacement.
		const existing = actorStore.actors.get(item.id);
		if (existing !== undefined) return existing;
		const actor = yield* createTileActorFx({
			foregroundLayer: surface.foregroundLayer,
			occlusionLayer: surface.occlusionLayer,
			glowLayer: surface.glowLayer,
			frames: application.frames,
			item,
			palette: readPaletteFn(),
			textures,
		});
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
		runSyncFn(destroyReleasedActorFx(actor));
	};
	const destroyReleasedActorFx: (actor: PixiTileActor) => Effect.Effect<void, never, never> =
		Effect.fn("MainReconciler.destroyReleasedActorFx")(function* (actor: PixiTileActor) {
			const delivery = pendingDeliveries.get(actor.item.id);
			if (delivery?.actor === actor) {
				pendingDeliveries.delete(actor.item.id);
				if (delivery.target !== undefined) yield* settleTargetFx(delivery.target, false);
			}
			yield* retireMoveSourceFx(actor);
			if (actorStore.actors.get(actor.item.id) === actor) yield* releaseActorFx(actor);
			else {
				yield* presentation.cancelActorFx(actor);
				yield* animator.cancelActorFx(actor);
			}
			// Cancelling a crossfade may already have retired this physical actor.
			if (actorStore.exitingActors.has(actor)) yield* actorStore.destroyExitingActorFx(actor);
		});

	const placeActorFx = Effect.fnUntraced(function* ({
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

	const settleTargetFx = Effect.fn("MainReconciler.settleTargetFx")(function* (
		{ targetId, impactActor, impactSlotKey }: ContactTarget,
		present = true,
	) {
		if (closed) return;
		// Outgoing requests wait only on earlier contacts. Waiting on all later arrivals here
		// would prevent the departure that those arrivals themselves need to unblock.
		// A target that is also an outgoing source must remain visible for its own flight.
		const targetSource = pendingMoveContactsBySource.get(targetId);
		if (targetSource !== undefined && targetSource.actor === impactActor) {
			const startFx = pendingMoveStarts.get(targetId);
			if (startFx !== undefined) yield* startFx();
			return;
		}
		const targetDelivery = pendingDeliveries.get(targetId);
		if (targetDelivery !== undefined && targetDelivery.actor === impactActor) {
			yield* startDeliveryFx(targetDelivery);
			return;
		}
		if (
			hasPendingTargetFn(
				pendingMoveIncomingByTarget.get(targetId),
				pendingDeliveries,
				impactActor,
			)
		)
			return;
		const targetActor = actorStore.actors.get(targetId);
		const nextTarget = latestItems.find((item) => item.id === targetId);
		if (impactActor === undefined && targetActor === undefined && nextTarget !== undefined) {
			const targetPose = yield* surface.readActorPoseFx(nextTarget);
			if (targetPose !== null) {
				const created = yield* createActorFx({
					hidden: present,
					item: nextTarget,
					pose: targetPose,
				});
				if (present)
					yield* presentation.appearFx({
						actor: created,
					});
			}
			return;
		}
		if (targetActor === undefined || targetActor !== impactActor) return;
		if (nextTarget !== undefined) {
			const targetPose = yield* surface.readActorPoseFx(nextTarget);
			if (targetPose !== null)
				yield* placeActorFx({
					actor: targetActor,
					item: nextTarget,
					pose: targetPose,
					present,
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
		const created =
			incoming !== undefined && incomingPose !== null
				? yield* createActorFx({
						hidden: present,
						item: incoming,
						pose: incomingPose,
					})
				: undefined;
		yield* releaseActorFx(targetActor);
		if (!present) {
			yield* destroyReleasedActorFx(targetActor);
			return;
		}
		if (created === undefined)
			yield* presentation.disappearFx({
				actor: targetActor,
				onCompleteFn: () => destroyReleasedActorFn(targetActor),
			});
		else
			yield* presentation.crossfadeFx({
				incoming: created,
				outgoing: targetActor,
				onCompleteFn: () => destroyReleasedActorFn(targetActor),
			});
	});
	const settleMoveContactFx = Effect.fn("MainReconciler.settleMoveContactFx")(function* (
		contact: MoveContact,
		present = true,
	) {
		const incomingOrders = pendingMoveIncomingByTarget.get(contact.targetId);
		if (!incomingOrders?.has(contact.order)) return;
		incomingOrders.delete(contact.order);
		if (incomingOrders.size === 0) pendingMoveIncomingByTarget.delete(contact.targetId);
		yield* settleTargetFx(contact, present);
	});
	const finishDeliveryFx = Effect.fn("MainReconciler.finishDeliveryFx")(function* (
		flight: DeliveryFlight,
	) {
		const { actor } = flight;
		if (pendingDeliveries.get(actor.item.id) !== flight) return;
		flight.arrived = true;
		const target = flight.target;
		flight.target = undefined;
		if (target !== undefined) yield* settleTargetFx(target);
		const canonical = latestTransition?.runtime.items.find((item) => item.id === actor.item.id);
		const stillInTransit = match(canonical)
			.with(
				{
					location: {
						scope: "delivery",
						generation: flight.generation,
						phase: flight.phase,
					},
				},
				() => true,
			)
			.otherwise(() => false);
		if (stillInTransit) return;
		pendingDeliveries.delete(actor.item.id);
		if (!actorStore.exitingActors.has(actor)) return;
		yield* presentation.disappearFx({
			actor,
			onCompleteFn: () => destroyReleasedActorFn(actor),
		});
	});
	const startDeliveryFx = Effect.fn("MainReconciler.startDeliveryFx")(function* (
		flight: DeliveryFlight,
	) {
		const { actor } = flight;
		// One actor keeps its earlier Move pose until that owner hands it to this delivery.
		if (
			closed ||
			flight.started ||
			pendingDeliveries.get(actor.item.id) !== flight ||
			pendingMoveContactsBySource.get(actor.item.id)?.actor === actor ||
			hasPendingTargetFn(
				pendingMoveIncomingByTarget.get(actor.item.id),
				pendingDeliveries,
				actor,
				flight.order,
			)
		)
			return;
		if (flight.target !== undefined && flight.target.impactActor === undefined) {
			const target = actorStore.actors.get(flight.target.targetId);
			flight.target = {
				...flight.target,
				impactActor: target,
				impactSlotKey: target === undefined ? null : readSlotKeyFn(target.item),
			};
		}
		const destination = yield* surface.readBoardPoseFx(flight.destination);
		if (destination === null) {
			yield* destroyReleasedActorFx(actor);
			return;
		}
		flight.started = true;
		yield* releaseActorFx(actor);
		surface.transientActorLayer.addChild(actor.container);
		yield* presentation.travelFx({
			actor,
			target: readContactPoseFn({
				moving: actor,
				target: destination,
			}),
			readTargetFn: () => {
				if (pendingDeliveries.get(actor.item.id) !== flight) return null;
				const target = flight.target?.impactActor;
				if (target !== undefined && !target.container.destroyed)
					return readContactPoseFn({
						moving: actor,
						target,
					});
				const pose = runSyncFn(surface.readBoardPoseFx(flight.destination));
				return pose === null
					? null
					: readContactPoseFn({
							moving: actor,
							target: pose,
						});
			},
			onCompleteFn: () => {
				runSyncFn(finishDeliveryFx(flight));
			},
		});
	});
	const retireMoveSourceFx = Effect.fn("MainReconciler.retireMoveSourceFx")(function* (
		actor: PixiTileActor,
		present = true,
	) {
		const source = pendingMoveContactsBySource.get(actor.item.id);
		if (source?.actor !== actor) return;
		pendingMoveContactsBySource.delete(actor.item.id);
		pendingMoveStarts.delete(actor.item.id);
		pendingMoveSourceOrder.delete(actor.item.id);
		pendingMoveMergeSources.delete(actor.item.id);
		yield* presentation.cancelActorFx(actor);
		for (const contact of source.contacts) {
			if (!pendingMoveIncomingByTarget.get(contact.targetId)?.has(contact.order)) continue;
			yield* settleMoveContactFx(contact, present);
		}
	});
	const rebasePresentationFx = Effect.gen(function* () {
		// Invalidate receipts before cancellation can synchronously invoke their callbacks.
		pendingMoveMergeSources.clear();
		pendingMoveContactsBySource.clear();
		pendingMoveStarts.clear();
		pendingMoveSourceOrder.clear();
		pendingMoveIncomingByTarget.clear();
		pendingDeliveries.clear();
		yield* presentation.cancelAllFx;
		for (const actor of [
			...actorStore.exitingActors,
		])
			yield* destroyReleasedActorFx(actor);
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
		latestTransition = transition;
		const nextItems = readItemsFn(transition);
		latestItems = nextItems;
		if (!present) yield* rebasePresentationFx;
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
		// A reused physical slot supersedes old departure choreography, not the live identity.
		const occupiedSlots = new Map(
			nextItems.map((item) => [
				readSlotKeyFn(item),
				item.id,
			]),
		);
		for (const actor of [
			...actorStore.exitingActors,
		]) {
			if (nextById.has(actor.item.id)) continue;
			const occupant = occupiedSlots.get(readSlotKeyFn(actor.item));
			if (occupant === undefined || occupant === actor.item.id) continue;
			yield* retireMoveSourceFx(actor, false);
			yield* destroyReleasedActorFx(actor);
		}
		const supersededDeliveryTargets: ContactTarget[] = [];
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
			// One visual order prevents two departing actors waiting on each other's later contact.
			// Same-commit Move contacts precede newly admitted delivery departures.
			for (const event of transition.events) {
				match(event)
					.with(
						{
							type: GameEventEnumSchema.enum.ItemMerged,
							via: "move",
						},
						(event) => {
							const targets = moveMergeTargetsBySource.get(event.sourceItemId) ?? [];
							targets.push({
								order: nextMoveContactOrder++,
								targetId: event.targetItemId,
								targetLocation: event.targetLocation,
							});
							moveMergeTargetsBySource.set(event.sourceItemId, targets);
						},
					)
					.otherwise(() => undefined);
			}
			const runtimeById = new Map(
				transition.runtime.items.map((item) => [
					item.id,
					item,
				]),
			);
			const previousById = new Map(
				(transition.previousRuntime?.items ?? []).map((item) => [
					item.id,
					item,
				]),
			);
			for (const flight of [
				...pendingDeliveries.values(),
			]) {
				const canonical = nextById.get(flight.actor.item.id);
				if (canonical !== undefined) {
					pendingDeliveries.delete(canonical.id);
					if (flight.target !== undefined) supersededDeliveryTargets.push(flight.target);
					yield* presentation.cancelActorFx(flight.actor);
					yield* actorStore.setActorFx(flight.actor);
					yield* drag.attachActorFx(flight.actor);
					if (!flight.arrived || flight.phase === "outbound")
						pendingTravel.set(flight.actor, null);
					continue;
				}
				const item = runtimeById.get(flight.actor.item.id);
				const delivery = match(item)
					.with(
						{
							location: {
								scope: "delivery",
							},
						},
						(item) => item,
					)
					.otherwise(() => undefined);
				if (flight.arrived && delivery === undefined) {
					yield* finishDeliveryFx(flight);
					continue;
				}
				const otherBoard = match(item)
					.with(
						{
							location: {
								scope: "board",
							},
						},
						() => true,
					)
					.otherwise(() => false);
				if (
					otherBoard ||
					(delivery === undefined && flight.phase === "returning") ||
					(item !== undefined && item.item.uid !== flight.actor.item.itemUid)
				)
					yield* destroyReleasedActorFx(flight.actor);
			}
			for (const item of transition.runtime.items) {
				const location = match(item.location)
					.with(
						{
							scope: "delivery",
						},
						(location) => location,
					)
					.otherwise(() => undefined);
				if (location === undefined) continue;
				const existing = pendingDeliveries.get(item.id);
				if (
					existing?.generation === location.generation &&
					existing.phase === location.phase
				)
					continue;
				const previous = previousById.get(item.id);
				const actor = existing?.actor ?? actorStore.actors.get(item.id);
				if (actor === undefined || actor.item.itemUid !== item.item.uid) continue;
				if (
					existing === undefined &&
					(previous?.location.scope !== "board" ||
						previous.item.uid !== item.item.uid ||
						!isSameTileActorLocationFn(previous.location, location.origin) ||
						!isSameTileActorLocationFn(actor.item.location, previous.location))
				)
					continue;
				const destination = match(location)
					.with(
						{
							phase: "returning",
						},
						({ origin }) => ({
							destination: origin,
							targetId: undefined,
						}),
					)
					.with(
						{
							phase: "outbound",
						},
						({ target }) => ({
							destination: nextById.get(target.ownerItemId)?.location,
							targetId: target.ownerItemId,
						}),
					)
					.exhaustive();
				if (
					destination.destination === undefined ||
					destination.destination.space !== actor.item.location.space
				)
					continue;
				if (existing !== undefined) {
					pendingDeliveries.delete(item.id);
					yield* presentation.cancelActorFx(actor);
					if (existing.target !== undefined)
						supersededDeliveryTargets.push(existing.target);
				}
				const targetActor =
					destination.targetId === undefined
						? undefined
						: actorStore.actors.get(destination.targetId);
				pendingDeliveries.set(item.id, {
					actor,
					order: existing?.order ?? nextMoveContactOrder++,
					generation: location.generation,
					phase: location.phase,
					destination: destination.destination,
					target:
						destination.targetId === undefined
							? undefined
							: {
									targetId: destination.targetId,
									impactActor: targetActor,
									impactSlotKey:
										targetActor === undefined
											? null
											: readSlotKeyFn(targetActor.item),
								},
					started: false,
					arrived: false,
				});
			}
			for (const event of transition.events) {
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
							pendingDeliveries.has(outgoing.item.id)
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
		const supersededContacts: MoveContact[] = [];
		if (present) {
			for (const [sourceId, targets] of moveMergeTargetsBySource) {
				const sourceActor = actorStore.actors.get(sourceId);
				if (sourceActor === undefined) continue;
				const existing = pendingMoveContactsBySource.get(sourceId);
				const contacts: MoveContact[] = existing?.contacts ?? [];
				const latestContact = targets.at(-1);
				if (latestContact === undefined) continue;
				const { order, targetId, targetLocation } = latestContact;
				const target = transition.previousRuntime?.items.find(
					(item) => item.id === targetId,
				);
				const location =
					target?.location.scope === "board" ? target.location : targetLocation;
				const pose =
					location !== undefined ? yield* surface.readBoardPoseFx(location) : null;
				if (pose === null) continue;
				const impactActor = actorStore.actors.get(targetId);
				const contact: MoveContact = {
					order,
					targetId,
					pose,
					impactActor,
					heldAtContact: impactActor?.dragging ?? false,
					impactSlotKey:
						impactActor === undefined ? null : readSlotKeyFn(impactActor.item),
				};
				// Keep the visible flight and only the newest queued destination.
				supersededContacts.push(...contacts.splice(existing?.active === undefined ? 0 : 1));
				contacts.push(contact);
				const incoming = pendingMoveIncomingByTarget.get(targetId) ?? new Map();
				incoming.set(order, contact);
				pendingMoveIncomingByTarget.set(targetId, incoming);
				if (contacts.length === 0) continue;
				contactsBySource.set(sourceId, contacts);
				if (existing === undefined) {
					pendingMoveContactsBySource.set(sourceId, {
						actor: sourceActor,
						contacts,
						active: undefined,
					});
					pendingMoveMergeSources.add(sourceId);
				}
				const firstContact = contacts[0];
				if (firstContact === undefined) continue;
				pendingMoveSourceOrder.set(sourceId, firstContact.order);
				if (existing?.active === undefined) {
					freshMoveSources.add(sourceId);
				}
			}
		}
		const finishMoveSourceFx = Effect.fn("MainReconciler.finishMoveSourceFx")(function* (
			actor: PixiTileActor,
		) {
			if (pendingMoveContactsBySource.get(actor.item.id)?.actor !== actor) return;
			pendingMoveContactsBySource.delete(actor.item.id);
			pendingMoveStarts.delete(actor.item.id);
			pendingMoveSourceOrder.delete(actor.item.id);
			pendingMoveMergeSources.delete(actor.item.id);
			if (closed || actor.container.destroyed) return;
			const delivery = pendingDeliveries.get(actor.item.id);
			if (delivery?.actor === actor) {
				yield* startDeliveryFx(delivery);
				return;
			}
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
		) => Effect.Effect<void, never, never> = (actor, contacts) =>
			Effect.gen(function* () {
				const source = pendingMoveContactsBySource.get(actor.item.id);
				if (source?.contacts !== contacts || source.active !== undefined) return;
				const contact = contacts[0];
				if (contact === undefined) return;
				source.active = contact;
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
								current !== contact.impactActor ||
								current.container.destroyed ||
								contact.heldAtContact ||
								current.dragging
									? contact.pose
									: current,
						});
					},
					onCompleteFn: () => {
						if (
							pendingMoveContactsBySource.get(actor.item.id) !== source ||
							source.active !== contact
						)
							return;
						source.active = undefined;
						source.contacts.shift();
						runSyncFn(
							Effect.gen(function* () {
								yield* settleMoveContactFx(contact);
								if (contacts.length > 0) yield* startMoveContactFx(actor, contacts);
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
			const actor = actorStore.actors.get(sourceId);
			const earlierIncoming = hasPendingTargetFn(
				pendingMoveIncomingByTarget.get(sourceId),
				pendingDeliveries,
				actor,
				sourceOrder,
			);
			if (
				!freshMoveSources.has(sourceId) ||
				startedMoveSources.has(sourceId) ||
				earlierIncoming
			)
				return;
			const contacts = contactsBySource.get(sourceId);
			if (
				contacts === undefined ||
				actor === undefined ||
				pendingMoveContactsBySource.get(sourceId)?.actor !== actor
			)
				return;
			startedMoveSources.add(sourceId);
			pendingMoveStarts.delete(sourceId);
			if (departureActors.has(actor)) yield* releaseActorFx(actor);
			yield* startMoveContactFx(actor, contacts);
		});
		for (const sourceId of freshMoveSources)
			pendingMoveStarts.set(sourceId, () => startPendingSourceFx(sourceId));
		for (const actor of departures) {
			const contacts = contactsBySource.get(actor.item.id);
			const retiringMoveSource =
				pendingMoveMergeSources.has(actor.item.id) && !freshMoveSources.has(actor.item.id);
			if (retiringMoveSource) yield* retireMoveSourceFx(actor);
			if (!retiringMoveSource && contacts !== undefined) {
				yield* startPendingSourceFx(actor.item.id);
				continue;
			}
			if (
				!retiringMoveSource &&
				hasPendingTargetFn(
					pendingMoveIncomingByTarget.get(actor.item.id),
					pendingDeliveries,
					actor,
				) &&
				contacts === undefined
			) {
				// Canonical removal ends a held gesture even while contact presentation retains its actor.
				if (actor.dragging) yield* drag.detachActorFx(actor);
				continue;
			}
			if (pendingDeliveries.has(actor.item.id)) continue;
			yield* releaseActorFx(actor);
			if (!present || !paired.has(actor)) {
				if (present) {
					yield* presentation.disappearFx({
						actor,
						onCompleteFn: () => destroyReleasedActorFn(actor),
					});
				} else yield* destroyReleasedActorFx(actor);
			}
		}
		for (const [sourceId, contacts] of contactsBySource) {
			if (!freshMoveSources.has(sourceId)) continue;
			if (contacts.length > 0) yield* startPendingSourceFx(sourceId);
		}
		for (const item of nextItems) {
			const pendingSource = pendingMoveContactsBySource.get(item.id);
			if (
				pendingSource !== undefined &&
				actorStore.actors.get(item.id) !== pendingSource.actor
			)
				yield* retireMoveSourceFx(pendingSource.actor);
			if (pendingMoveMergeSources.has(item.id)) continue;
			if (
				hasPendingTargetFn(
					pendingMoveIncomingByTarget.get(item.id),
					pendingDeliveries,
					actorStore.actors.get(item.id),
				) &&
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
					actorStore.actors.get(outgoing.item.id) === outgoing &&
					hasPendingTargetFn(
						pendingMoveIncomingByTarget.get(outgoing.item.id),
						pendingDeliveries,
						outgoing,
					) &&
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
		for (const target of supersededDeliveryTargets) yield* settleTargetFx(target, false);
		for (const contact of supersededContacts) {
			yield* settleMoveContactFx(contact, false);
		}
		for (const flight of pendingDeliveries.values()) yield* startDeliveryFx(flight);
		yield* drag.requestRefreshFx;
		yield* drag.refreshHoverFx;
	});

	const boardArriveFx = Effect.fn("MainReconciler.boardArriveFx")(function* (
		transition: CommittedTransitionSchema.Type,
	) {
		if (closed) return;
		latestTransition = transition;
		yield* rebasePresentationFx;
		for (const actor of [
			...actorStore.actors.values(),
		])
			yield* destroyReleasedActorFx(actor);
		for (const actor of [
			...actorStore.exitingActors,
		])
			yield* destroyReleasedActorFx(actor);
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
			runtime.spaceUidByInstance[query.space] !== query.spaceUid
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
		closeFx: Effect.gen(function* () {
			closed = true;
			latestItems = [];
			latestTransition = undefined;
			application.app.canvas.removeEventListener(LocateEvent, locateFn);
			yield* rebasePresentationFx;
		}),
	} satisfies MainReconciler;
});
