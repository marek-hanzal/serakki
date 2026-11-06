import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";

import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readTileActorFromViewFx } from "~/tile-presentation/fx/readTileActorFromViewFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import type { DropPresentation } from "~/tile-interaction/type/DropPresentation";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { MainSurface } from "~/game-scene/service/MainSurface";
import type { ActorPose } from "~/game-scene/type/ActorPose";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import { locateBoardItemFx } from "~/game-scene/fx/locateBoardItemFx";
import { isMatching, match, P } from "ts-pattern";

interface CreateMainReconcilerProps {
	readonly application: SceneApplication;
	readonly drag: MainDragController;
	readonly dropPresentation: DropPresentation;
	readonly game: GameEngine;
	readonly readPaletteFn: () => ScenePalette;
	readonly textures: TextureStore;
}

interface MainReconciler {
	readonly hydrateFx: (transition: GameSceneFrame) => Effect.Effect<void, never, never>;
	readonly reconcileFx: (transition: GameSceneFrame) => Effect.Effect<void, never, never>;
	readonly boardArriveFx: (transition: GameSceneFrame) => Effect.Effect<void, never, never>;
	readonly settleDroppedActorFx: (
		actor: TileActor,
		swap?: boolean,
	) => Effect.Effect<void, never, never>;
	readonly refreshVisualsFx: Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

interface ContactTarget {
	readonly targetId: string;
	readonly impactActor: TileActor | undefined;
	readonly impactSlotKey: string | null;
}

interface MoveContact extends ContactTarget {
	readonly order: number;
	readonly pose: ActorPose;
	readonly heldAtContact: boolean;
}

interface PendingMoveSource {
	readonly actor: TileActor;
	readonly contacts: MoveContact[];
	active: MoveContact | undefined;
	// Completion advances the queue; its admitted order changes only on a new contact admission.
	order: number | undefined;
	startFx: (() => Effect.Effect<void, never, never>) | undefined;
}

interface DeliveryFlight {
	readonly actor: TileActor;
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
	actor: TileActor | undefined,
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
	readonly moving: TileActor | null;
	readonly target: TileActor | ActorPose;
}): PresentationRuntime.Target => {
	const { scale, targetX, targetY, targetPivotX, targetPivotY } = match(target)
		.with(
			P.select({
				container: P._,
			}),
			(actor) => ({
				scale: actor.container.scale.x,
				targetX: actor.container.position.x,
				targetY: actor.container.position.y,
				targetPivotX: actor.grabOffset.x,
				targetPivotY: actor.grabOffset.y,
			}),
		)
		.otherwise((pose) => ({
			scale: 1,
			targetX: pose.x,
			targetY: pose.y,
			targetPivotX: 0,
			targetPivotY: 0,
		}));
	const size = target.size * scale;

	return {
		size,
		x:
			targetX -
			targetPivotX * scale +
			((moving?.grabOffset.x ?? 0) * size) / Math.max(1, moving?.size ?? 1),
		y:
			targetY -
			targetPivotY * scale +
			((moving?.grabOffset.y ?? 0) * size) / Math.max(1, moving?.size ?? 1),
	};
};

/** Projects the current canonical Board into retained Three.js actors. Interaction owns held poses. */
export const createMainReconcilerFx = Effect.fn("createMainReconcilerFx")(function* ({
	application,
	drag,
	dropPresentation,
	game,
	readPaletteFn,
	textures,
}: CreateMainReconcilerProps) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const presentation = yield* PresentationRuntime;
	const surface = yield* MainSurface;
	const context = yield* Effect.context<MainActorStore | ActorAnimator | PresentationRuntime>();
	const runSyncFn = Effect.runSyncWith(context);
	let closed = false;
	let latestItems: readonly TileActorItem[] = [];
	let latestTransition: GameSceneFrame | undefined;
	// Engine commits can arrive during a flight; keep its visual impact pending across reconciles.
	const pendingMoveContactsBySource = new Map<string, PendingMoveSource>();
	const pendingMoveIncomingByTarget = new Map<string, Map<number, MoveContact>>();
	const pendingDeliveries = new Map<string, DeliveryFlight>();
	let nextMoveContactOrder = 0;
	const pendingTravel = new WeakMap<TileActor, TileActor | null>();
	const readSlotKeyFn = (item: TileActorItem) =>
		`${item.location.space}:${item.location.position.x}:${item.location.position.y}`;
	const readItemsFx = (frame: GameSceneFrame) =>
		Effect.forEach(frame.board.actors, (actor) =>
			readTileActorFromViewFx({
				game,
				actor,
				space: frame.board.space,
			}),
		).pipe(Effect.orDie);

	const updateActorFx = Effect.fnUntraced(function* ({
		actor,
		item,
		pose,
	}: {
		readonly actor: TileActor;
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
		(origin === undefined ? pose.layer : surface.transientActorLayer).add(actor.container);
		return actor;
	});

	const retireHeldSwapFx = Effect.fnUntraced(function* (actor: TileActor) {
		if (!(yield* dropPresentation.cancelSwapFx(actor))) return;
		pendingTravel.delete(actor);
		yield* animator.cancelChannelFx(actor, "swap-lift");
	});

	const releaseActorFx = Effect.fn("MainReconciler.releaseActorFx")(function* (actor: TileActor) {
		if (actorStore.actors.get(actor.item.id) !== actor) return;
		pendingTravel.delete(actor);
		yield* retireHeldSwapFx(actor);
		// The exiting actor can still be visible in a fade or the next flight.
		yield* drag.detachActorFx(actor, true);
		yield* presentation.cancelActorFx(actor, true);
		yield* animator.cancelActorFx(actor);
		yield* actorStore.releaseActorFx(actor.item.id);
	});

	const destroyReleasedActorFn = (actor: TileActor) => {
		if (!actorStore.exitingActors.has(actor)) return;
		runSyncFn(destroyReleasedActorFx(actor));
	};
	const destroyReleasedActorFx: (actor: TileActor) => Effect.Effect<void, never, never> =
		Effect.fn("MainReconciler.destroyReleasedActorFx")(function* (actor: TileActor) {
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
		swap = false,
		targetActor,
	}: {
		readonly actor: TileActor;
		readonly item: TileActorItem;
		readonly pose: ActorPose;
		readonly present: boolean;
		readonly swap?: boolean;
		readonly targetActor: TileActor | undefined;
	}) {
		const moved = !isSameTileActorLocationFn(actor.item.location, item.location);
		const previousSize = actor.size * actor.container.scale.x;
		const poseChannelActive = yield* animator.isChannelActiveFx(actor, "pose");
		const traveling = yield* presentation.isTravelingFx(actor);
		const heldSwap = yield* dropPresentation.readSwapFx(actor);
		const retargetTravel = present && moved && traveling;
		// A request owns position while artwork loads and between its animation phases too.
		const poseOwned =
			actor.dragging ||
			heldSwap !== undefined ||
			((poseChannelActive || traveling) && !retargetTravel);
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
					x: actor.container.position.x,
					y: actor.container.position.y,
					z: actor.container.position.z,
				});
			}
			surface.transientActorLayer.add(actor.container);
			yield* presentation.travelFx({
				actor,
				swap,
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
						!flightTargetActor.closed &&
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
					if (actorStore.actors.get(item.id) !== actor || actor.closed) return;
					const latest = runSyncFn(surface.readActorPoseFx(actor.item));
					if (latest !== null) latest.layer.add(actor.container);
					runSyncFn(drag.settleOriginGhostFx(actor));
					runSyncFn(drag.refreshHoverFx);
				},
			});
			return;
		}
		if (actor.container.parent !== pose.layer) pose.layer.add(actor.container);
		if (
			actor.container.position.x !== pose.x ||
			actor.container.position.y !== pose.y ||
			actor.container.scale.x !== 1
		) {
			yield* animator.setFx({
				actor,
				channel: "pose",
				scale: 1,
				x: pose.x,
				y: pose.y,
				z: actor.container.position.z,
			});
		}
		yield* drag.settleOriginGhostFx(actor);
	});

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Contact settlement orders pending departures and arrivals before it may adopt, replace or retire the visible target.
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
			const startFx = targetSource.startFx;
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
		// biome-ignore lint/plugin/review-if-heavy-block: The earlier guards honor departing owners and pending contacts before the exact surviving impact actor can be placed.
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
		const canonical = latestTransition?.board.deliveries.find(
			(item) => item.itemId === actor.item.id,
		);
		const stillInTransit =
			canonical?.generation === flight.generation && canonical.phase === flight.phase;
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
			// biome-ignore lint/plugin/review-long-condition: A delivery may start only once while it still owns its actor and all earlier Move contacts have released that actor.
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
		surface.transientActorLayer.add(actor.container);
		yield* presentation.travelFx({
			actor,
			target: readContactPoseFn({
				moving: actor,
				target: destination,
			}),
			readTargetFn: () => {
				if (pendingDeliveries.get(actor.item.id) !== flight) return null;
				const target = flight.target?.impactActor;
				if (target !== undefined && !target.closed)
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
		actor: TileActor,
		present = true,
	) {
		const source = pendingMoveContactsBySource.get(actor.item.id);
		if (source?.actor !== actor) return;
		pendingMoveContactsBySource.delete(actor.item.id);
		source.startFx = undefined;
		yield* presentation.cancelActorFx(actor);
		for (const contact of source.contacts) {
			if (!pendingMoveIncomingByTarget.get(contact.targetId)?.has(contact.order)) continue;
			yield* settleMoveContactFx(contact, present);
		}
	});
	const rebasePresentationFx = Effect.gen(function* () {
		// Invalidate receipts before cancellation can synchronously invoke their callbacks.
		for (const source of pendingMoveContactsBySource.values()) source.startFx = undefined;
		pendingMoveContactsBySource.clear();
		pendingMoveIncomingByTarget.clear();
		pendingDeliveries.clear();
		yield* presentation.cancelAllFx;
		for (const actor of [
			...actorStore.exitingActors,
		])
			yield* destroyReleasedActorFx(actor);
	});

	const finishMoveSourceFx = Effect.fn("MainReconciler.finishMoveSourceFx")(function* (
		actor: TileActor,
	) {
		const source = pendingMoveContactsBySource.get(actor.item.id);
		if (source?.actor !== actor) return;
		pendingMoveContactsBySource.delete(actor.item.id);
		source.startFx = undefined;
		if (closed || actor.closed) return;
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
				surface.transientActorLayer.add(actor.container);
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
						if (latestPose !== null) latestPose.layer.add(actor.container);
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
		actor: TileActor,
		contacts: readonly MoveContact[],
	) => Effect.Effect<void, never, never> = (actor, contacts) =>
		Effect.gen(function* () {
			const source = pendingMoveContactsBySource.get(actor.item.id);
			if (source?.contacts !== contacts || source.active !== undefined) return;
			const contact = contacts[0];
			if (contact === undefined) return;
			source.active = contact;
			surface.transientActorLayer.add(actor.container);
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
							current.closed ||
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

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Reconciliation orders canonical replacement, event origins, move contacts, departures, and arrivals in one temporal scene transaction.
	const reconcileTransitionFx = Effect.fn("MainReconciler.reconcileTransitionFx")(function* ({
		present,
		transition,
	}: {
		readonly present: boolean;
		readonly transition: GameSceneFrame;
	}) {
		if (closed) return;
		latestTransition = transition;
		const nextItems = yield* readItemsFx(transition);
		const previousById = new Map(actorStore.canonicalItems);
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
		const previousOccupiedSlots = new Map(
			[
				...previousById.values(),
			].map((item) => [
				readSlotKeyFn(item),
				item.id,
			]),
		);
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
			const slot = readSlotKeyFn(actor.item);
			const occupant = occupiedSlots.get(slot);
			if (occupant === undefined || occupant === actor.item.id) continue;
			// A replacement or output already shared this publication with the departure.
			// Only a newly claimed slot supersedes its flight or outgoing crossfade.
			if (previousOccupiedSlots.get(slot) === occupant) continue;
			yield* retireMoveSourceFx(actor, false);
			yield* destroyReleasedActorFx(actor);
		}
		const supersededDeliveryTargets: ContactTarget[] = [];
		const moveInteractionTargetsBySource = new Map<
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
				readonly actor: TileActor;
				readonly pose: PresentationRuntime.Target;
			}
		>();
		const popAtDestination = new Set<string>();
		if (present) {
			// Contacts precede delivery departures; only actors already visible can anchor a hint.
			for (const hint of transition.hints) {
				if (
					!isMatching(
						{
							kind: "move-contact",
							space: transition.board.space,
						},
						hint,
					)
				)
					continue;
				const source = actorStore.actors.get(hint.source.itemId);
				if (source?.item.itemUid !== hint.source.appearance.itemUid) continue;
				const targets = moveInteractionTargetsBySource.get(hint.source.itemId) ?? [];
				targets.push({
					order: nextMoveContactOrder++,
					targetId: hint.target.itemId,
					targetLocation: hint.target.location,
				});
				moveInteractionTargetsBySource.set(hint.source.itemId, targets);
			}
			const deliveryById = new Map(
				transition.board.deliveries.map((delivery) => [
					delivery.itemId,
					delivery,
				]),
			);
			for (const flight of [
				...pendingDeliveries.values(),
			]) {
				const canonical = nextById.get(flight.actor.item.id);
				if (canonical !== undefined) {
					pendingDeliveries.delete(canonical.id);
					if (flight.target !== undefined) supersededDeliveryTargets.push(flight.target);
					const continueTravel = !flight.arrived || flight.phase === "outbound";
					yield* presentation.cancelActorFx(flight.actor, continueTravel);
					yield* actorStore.setActorFx(flight.actor);
					yield* drag.attachActorFx(flight.actor);
					if (continueTravel) pendingTravel.set(flight.actor, null);
					continue;
				}
				const delivery = deliveryById.get(flight.actor.item.id);
				const endedElsewhere = transition.hints.some(
					(hint) =>
						isMatching(
							{
								kind: "delivery-ended",
								flight: {
									itemId: flight.actor.item.id,
								},
							},
							hint,
						) &&
						hint.flight.generation === flight.generation &&
						isMatching(
							{
								result: {
									kind: P.not("removed"),
								},
							},
							hint,
						),
				);
				if (
					// biome-ignore lint/plugin/review-long-condition: A flight actor is retired after another owner takes it, its return disappears, or its item definition changes.
					endedElsewhere ||
					(delivery === undefined && flight.phase === "returning") ||
					(delivery !== undefined && delivery.itemUid !== flight.actor.item.itemUid)
				) {
					yield* destroyReleasedActorFx(flight.actor);
				} else if (flight.arrived && delivery === undefined)
					yield* finishDeliveryFx(flight);
			}
			for (const delivery of transition.board.deliveries) {
				const existing = pendingDeliveries.get(delivery.itemId);
				if (
					existing?.generation === delivery.generation &&
					existing.phase === delivery.phase
				)
					continue;
				const previous = previousById.get(delivery.itemId);
				const actor = existing?.actor ?? actorStore.actors.get(delivery.itemId);
				if (actor === undefined || actor.item.itemUid !== delivery.itemUid) continue;
				if (
					// biome-ignore lint/plugin/review-long-condition: An existing flight already owns the actor. A new flight must prove the previous item and both sides of its origin handoff.
					existing === undefined &&
					(previous?.itemUid !== delivery.itemUid ||
						!isSameTileActorLocationFn(previous.location, delivery.origin) ||
						!isSameTileActorLocationFn(actor.item.location, previous.location))
				)
					continue;
				const destination = delivery.destination;
				if (destination === null || destination.space !== actor.item.location.space)
					continue;
				if (existing !== undefined) {
					pendingDeliveries.delete(delivery.itemId);
					yield* presentation.cancelActorFx(actor, true);
					if (existing.target !== undefined)
						supersededDeliveryTargets.push(existing.target);
				}
				const targetActor =
					delivery.targetItemId === undefined
						? undefined
						: actorStore.actors.get(delivery.targetItemId);
				pendingDeliveries.set(delivery.itemId, {
					actor,
					order: existing?.order ?? nextMoveContactOrder++,
					generation: delivery.generation,
					phase: delivery.phase,
					destination,
					target:
						delivery.targetItemId === undefined
							? undefined
							: {
									targetId: delivery.targetItemId,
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
			for (const hint of transition.hints) {
				if (
					!isMatching(
						{
							kind: "placement-origin",
							space: transition.board.space,
						},
						hint,
					)
				)
					continue;
				const item = nextById.get(hint.item.itemId);
				const origin =
					hint.origin === undefined
						? undefined
						: actorStore.actors.get(hint.origin.itemId);
				if (
					item === undefined ||
					item.itemUid !== hint.item.appearance.itemUid ||
					!isSameTileActorLocationFn(item.location, hint.item.location) ||
					actorStore.actors.has(item.id)
				)
					continue;
				if (origin === undefined || origin.item.location.space !== item.location.space) {
					popAtDestination.add(item.id);
					continue;
				}
				// A departing owner still anchors outputs; its own former cell crossfades in place.
				if (
					hint.origin !== undefined &&
					!nextById.has(hint.origin.itemId) &&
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
		const priorBySlot = new Map<string, TileActor>();
		const departures: TileActor[] = [];
		for (const actor of actorStore.actors.values()) {
			const key = readSlotKeyFn(actor.item);
			priorBySlot.set(key, actor);
			const next = nextById.get(actor.item.id);
			if (next === undefined || actor.item.location.space !== next.location.space)
				departures.push(actor);
			const swap = yield* dropPresentation.readSwapFx(actor);
			if (swap === undefined) continue;
			const previousLocation = previousById.get(actor.item.id)?.location ?? swap.origin;
			if (
				// biome-ignore lint/plugin/review-long-condition: A held Swap survives only while its canonical Item stays at the origin or the committed destination.
				!present ||
				next === undefined ||
				(!isSameTileActorLocationFn(next.location, previousLocation) &&
					!isSameTileActorLocationFn(next.location, swap.destination))
			) {
				yield* retireHeldSwapFx(actor);
				if (!present)
					yield* animator.setFx({
						actor,
						channel: "swap-lift",
						z: 0,
					});
			}
		}
		const departureBySlot = new Map(
			departures.map((actor) => [
				readSlotKeyFn(actor.item),
				actor,
			]),
		);
		const replacementById = new Map(
			present
				? nextItems.flatMap((item) => {
						if (actorStore.actors.has(item.id)) return [];
						if (popAtDestination.has(item.id)) return [];
						const key = readSlotKeyFn(item);
						const outgoing = departureBySlot.get(key);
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
				Number(moveInteractionTargetsBySource.has(right.item.id)) -
				Number(moveInteractionTargetsBySource.has(left.item.id)),
		);
		const contactsBySource = new Map<string, MoveContact[]>();
		const freshMoveSources = new Set<string>();
		const supersededContacts: MoveContact[] = [];
		if (present) {
			for (const [sourceId, targets] of moveInteractionTargetsBySource) {
				const sourceActor = actorStore.actors.get(sourceId);
				if (sourceActor === undefined) continue;
				const existing = pendingMoveContactsBySource.get(sourceId);
				const contacts: MoveContact[] = existing?.contacts ?? [];
				const latestContact = targets.at(-1);
				if (latestContact === undefined) continue;
				const { order, targetId, targetLocation } = latestContact;
				const location = targetLocation;
				const pose =
					location !== undefined ? yield* surface.readBoardPoseFx(location) : null;
				if (pose === null) continue;
				// Contact ownership can precede the drop receipt and its first animation frame.
				yield* retireHeldSwapFx(sourceActor);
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
				contactsBySource.set(sourceId, contacts);
				const source: PendingMoveSource = existing ?? {
					actor: sourceActor,
					contacts,
					active: undefined,
					order: undefined,
					startFx: undefined,
				};
				if (existing === undefined) pendingMoveContactsBySource.set(sourceId, source);
				const firstContact = contacts[0];
				if (firstContact === undefined) continue;
				source.order = firstContact.order;
				// biome-ignore lint/plugin/review-if-heavy-block: These guards admit each contact and its pose in order. Freshness is checked after queue ownership and order have been recorded.
				if (existing?.active === undefined) {
					freshMoveSources.add(sourceId);
				}
			}
		}
		const startedMoveSources = new Set<string>();
		const departureActors = new Set(departures);
		const startPendingSourceFx = Effect.fn("MainReconciler.startPendingSourceFx")(function* (
			sourceId: string,
		) {
			const sourceOrder = pendingMoveContactsBySource.get(sourceId)?.order ?? Infinity;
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
			if (contacts === undefined || actor === undefined) return;
			const source = pendingMoveContactsBySource.get(sourceId);
			if (source?.actor !== actor) return;
			startedMoveSources.add(sourceId);
			source.startFx = undefined;
			if (departureActors.has(actor)) yield* releaseActorFx(actor);
			yield* startMoveContactFx(actor, contacts);
		});
		for (const sourceId of freshMoveSources) {
			const source = pendingMoveContactsBySource.get(sourceId);
			if (source === undefined) continue;
			source.startFx = () =>
				pendingMoveContactsBySource.get(sourceId) === source
					? startPendingSourceFx(sourceId)
					: Effect.void;
		}
		for (const actor of departures) {
			const contacts = contactsBySource.get(actor.item.id);
			const retiringMoveSource =
				pendingMoveContactsBySource.has(actor.item.id) &&
				!freshMoveSources.has(actor.item.id);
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
			if (pendingMoveContactsBySource.has(item.id)) continue;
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
										created.closed
									)
										return;
									const latest = runSyncFn(surface.readActorPoseFx(created.item));
									if (latest !== null) latest.layer.add(created.container);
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
				targetActor: priorBySlot.get(key),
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
		transition: GameSceneFrame,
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
		const items = yield* readItemsFx(transition);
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
			yield* updateActorFx({
				actor,
				item: actor.item,
				pose,
			});
		}
	});

	const locateFn = (event: Event) => {
		if (!(event instanceof CustomEvent)) return;
		const detail: unknown = event.detail;
		const query = LocateRequestSchema.safeParse(detail);
		if (query.success)
			query.data.replyFn(
				closed
					? null
					: runSyncFn(
							locateBoardItemFx({
								application,
								board: latestTransition?.board,
								query: query.data,
							}),
						),
			);
	};
	application.canvas.addEventListener(LocateEvent, locateFn);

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
		settleDroppedActorFx: Effect.fn("MainReconciler.settleDroppedActorFx")(function* (
			actor,
			swap?: boolean,
		) {
			if (closed || actor.dragging || actorStore.actors.get(actor.item.id) !== actor) return;
			const returnLift = swap === false && !pendingTravel.has(actor);
			if (returnLift) {
				if (yield* presentation.isTravelingFx(actor)) return;
				yield* animator.cancelChannelFx(actor, "swap-lift");
				if (actor.container.position.z <= 0) return;
			} else if (!pendingTravel.has(actor)) return;
			const item = actorStore.canonicalItems.get(actor.item.id);
			if (item === undefined) return;
			const pose = yield* surface.readActorPoseFx(item);
			if (pose === null) return;
			if (returnLift) pendingTravel.set(actor, null);
			// The Worker receipt follows projection. Only this held pose remains to settle;
			// replaying the Board would retire already admitted lifecycle feedback.
			yield* placeActorFx({
				actor,
				item,
				pose,
				present: true,
				swap: swap === true,
				targetActor: undefined,
			});
		}),
		refreshVisualsFx,
		closeFx: Effect.gen(function* () {
			closed = true;
			latestItems = [];
			latestTransition = undefined;
			application.canvas.removeEventListener(LocateEvent, locateFn);
			yield* rebasePresentationFx;
		}),
	} satisfies MainReconciler;
});
