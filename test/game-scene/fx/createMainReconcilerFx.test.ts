// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { describe, expect, it, vi } from "vitest";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import type { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { updateActorProgressFx } from "~/tile-rendering/fx/updateActorProgressFx";
import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	createRuntimeItem,
	projectionProbeState as projectionState,
	transition,
	updateTileActorMock,
} from "./createMainReconcilerFx.test/fixture";
const ActorIds = {
	material: 10010,
	jobOwner: 10011,
	wolf: 10012,
	sheep: 10013,
	eaten: 10014,
	key: 10015,
	splinter: 10016,
	ghost: 10017,
	portal: 10018,
	a: 10019,
	b: 10020,
	c: 10021,
	first: 10022,
	second: 10023,
	target: 10024,
	source: 10025,
	target0: 10026,
	traveler: 10027,
	heldMove: 10028,
	heldTarget: 10029,
	existing: 10030,
	progress: 10031,
	pending: 10032,
	origin: 10033,
	output: 10034,
	producer: 10035,
	distant: 10036,
	bird: 10037,
	retired: 10038,
	otherBird: 10039,
};

const Uids = {
	eaten: 1019,
	key: 1020,
	interactionTest: 1018,
	changed: 1021,
	final: 1022,
	pressScene: 1023,
	anotherTake: 1024,
};

const SurfaceIds = {
	home: 9001,
	remote: 9002,
};

describe("main reconciliation / snapshot ownership", () => {
	it("releases a consumed material immediately and retires its outgoing slide on rebase", () => {
		const material = createItem(ActorIds.material, boardLocation);
		const owner = createItem(ActorIds.jobOwner, {
			...boardLocation,
			position: {
				x: 2,
				y: 1,
			},
		});
		const source = createActor(material);
		const target = createActor(owner);
		const pose = {
			x: 200,
			y: 120,
			size: 80,
		};
		const harness = createReconcilerHarness({
			actor: source,
			pose,
		});
		Effect.runSync(harness.store.setActorFx(target));
		projectionState.main = [
			owner,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemConsumed,
						space: boardLocation.space,
						sourceItemId: material.id,
						ownerItemId: owner.id,
						itemUid: material.itemUid,
						sourceLocation: material.location,
					},
				]),
			),
		);
		const [departure] = harness.disappears;
		if (departure === undefined) throw new Error("Expected a material departure.");
		expect(harness.canonicalItems.has(material.id)).toBe(false);
		expect(harness.actors.has(material.id)).toBe(false);
		expect(harness.store.exitingActors.has(source)).toBe(true);
		expect(source.interactive).toBe(false);
		expect(source.container.parent).toBe(harness.transientActorLayer);
		expect(departure.actor).toBe(source);
		expect(departure.slideTo).toMatchObject({
			x: pose.x,
			y: pose.y,
		});
		expect(harness.travels).toHaveLength(0);
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(harness.disappears).toHaveLength(1);
		Effect.runSync(harness.reconciler.hydrateFx(transition(4)));
		expect(source.closed).toBe(true);
		expect(harness.store.exitingActors.size).toBe(0);
		departure.onCompleteFn();
		expect(harness.actors.get(owner.id)).toBe(target);
		expect(target.closed).toBe(false);
	});

	it("keeps a Move source visible until its replacement crossfades at the contacted target", () => {
		const source = createItem(ActorIds.wolf, boardLocation);
		const targetLocation = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem(ActorIds.sheep, targetLocation);
		const replacement = createItem(ActorIds.eaten, targetLocation, {
			itemUid: Uids.eaten,
		});
		const output = createItem(ActorIds.key, boardLocation, {
			itemUid: Uids.key,
		});
		const distantOutput = createItem(ActorIds.splinter, {
			...boardLocation,
			position: {
				x: 2,
				y: 1,
			},
		});
		const sourceActor = createActor(source);
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			replacement,
			output,
			distantOutput,
		];
		const runtimeItem = createRuntimeItem;
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemInteracted,
							space: SurfaceIds.home,
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							via: "move",
							on: "apply" as const,
							interactionUid: Uids.interactionTest,
						},
						{
							type: "item:spawned",
							itemId: replacement.id,
							itemUid: replacement.itemUid,
							originItemId: source.id,
							location: replacement.location,
						},
						{
							type: "item:spawned",
							itemId: output.id,
							itemUid: output.itemUid,
							originItemId: target.id,
							location: output.location,
						},
						{
							type: "item:spawned",
							itemId: distantOutput.id,
							itemUid: distantOutput.itemUid,
							originItemId: source.id,
							location: distantOutput.location,
						},
					],
					{
						previousItems: [
							runtimeItem(source),
							runtimeItem(target),
						],
						items: [
							runtimeItem(replacement),
							runtimeItem(output),
							runtimeItem(distantOutput),
						],
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(harness.travels[0]?.actor).toBe(sourceActor);
		expect(harness.actors.has(replacement.id)).toBe(false);
		expect(harness.arrivals.map(({ actor }) => actor.item.id)).toEqual([
			output.id,
			distantOutput.id,
		]);
		expect(sourceActor.item).toBe(source);
		expect(sourceActor.container.parent).toBe(harness.transientActorLayer);
		expect(harness.disappears).toHaveLength(0);
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(sourceActor.closed).toBe(false);
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		expect(harness.actors.has(replacement.id)).toBe(false);
		expect(harness.crossfades).toHaveLength(0);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.crossfades).toHaveLength(1);
		expect(harness.crossfades[0]?.outgoing).toBe(targetActor);
		expect(harness.actors.get(replacement.id)?.item).toBe(replacement);
		Effect.runSync(harness.reconciler.reconcileFx(transition(4)));
		expect(targetActor.closed).toBe(false);
		harness.crossfades[0]?.onCompleteFn?.();
		expect(targetActor.closed).toBe(true);
		expect(harness.disappears).toHaveLength(1);
		harness.disappears[0]?.onCompleteFn?.();
		expect(sourceActor.closed).toBe(true);
	});
	it("retires released Move sources on Board arrival or resize without reviving late callbacks", () => {
		for (const mode of [
			"arrival",
			"rebase",
		] as const) {
			const source = createItem(ActorIds.ghost, boardLocation);
			const target = createItem(ActorIds.portal, {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			});
			const sourceActor = createActor(source);
			const harness = createReconcilerHarness({
				actor: sourceActor,
			});
			Effect.runSync(harness.store.setActorFx(createActor(target)));
			projectionState.main = [
				target,
			];
			const items = [
				source,
				target,
			].map((item) => createRuntimeItem(item));
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						2,
						[
							{
								type: GameEventEnumSchema.enum.ItemInteracted,
								space: SurfaceIds.home,
								sourceItemId: source.id,
								sourceItemUid: source.itemUid,
								targetItemId: target.id,
								targetItemUid: target.itemUid,
								via: "move",
								on: "receive" as const,
								interactionUid: Uids.interactionTest,
							},
						],
						{
							previousItems: items,
							items: items.slice(1),
						},
					),
				),
			);
			expect(harness.travels).toHaveLength(1);
			const moved = createItem(source.id, {
				...boardLocation,
				space: SurfaceIds.remote,
			});
			projectionState.main = [
				moved,
			];
			Effect.runSync(
				mode === "arrival"
					? harness.reconciler.boardArriveFx(transition(3))
					: harness.reconciler.hydrateFx(transition(3)),
			);
			expect(sourceActor.closed).toBe(true);
			expect(harness.store.exitingActors.size).toBe(0);
			const arrivedActor = harness.store.actors.get(source.id);
			expect(arrivedActor).toBeDefined();
			projectionState.main = [
				createItem(source.id, moved.location, {
					itemUid: Uids.changed,
				}),
			];
			Effect.runSync(harness.reconciler.reconcileFx(transition(4)));
			expect(arrivedActor?.item.itemUid).toBe(Uids.changed);
			harness.travels[0]?.onCompleteFn?.();
			expect(arrivedActor?.item.itemUid).toBe(Uids.changed);
			expect(arrivedActor?.closed).toBe(false);
			expect(harness.store.exitingActors.size).toBe(0);
		}
	});
	it("does not let a later incoming contact block an earlier queued departure", () => {
		for (const settlement of [
			"landing",
			"departure",
		] as const) {
			const a = createItem(ActorIds.a, boardLocation);
			const b = createItem(ActorIds.b, {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			});
			const c = createItem(ActorIds.c, {
				...boardLocation,
				position: {
					x: 2,
					y: 0,
				},
			});
			const harness = createReconcilerHarness({
				actor: createActor(a),
			});
			Effect.runSync(harness.store.setActorFx(createActor(b)));
			Effect.runSync(harness.store.setActorFx(createActor(c)));
			projectionState.main = [
				a,
				b,
				c,
			];
			const items = [
				a,
				b,
				c,
			].map((item) => createRuntimeItem(item));
			const currentItems = items;
			const interacted = (source: typeof a, target: typeof a) => ({
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: SurfaceIds.home,
				sourceItemId: source.id,
				sourceItemUid: source.itemUid,
				targetItemId: target.id,
				targetItemUid: target.itemUid,
				via: "move" as const,
				on: "apply" as const,
				interactionUid: Uids.interactionTest,
			});
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						2,
						[
							interacted(a, b),
						],
						{
							previousItems: items,
							items: currentItems,
						},
					),
				),
			);
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						3,
						[
							interacted(b, c),
						],
						{
							previousItems: currentItems,
							items: currentItems,
						},
					),
				),
			);
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						4,
						[
							interacted(c, b),
						],
						{
							previousItems: currentItems,
							items: currentItems,
						},
					),
				),
			);
			expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
				a.id,
			]);
			if (settlement !== "departure") harness.travels[0]?.onCompleteFn?.();
			else {
				projectionState.main = [
					b,
					c,
				];
				Effect.runSync(harness.reconciler.reconcileFx(transition(5)));
				expect(harness.actors.has(a.id)).toBe(false);
				expect(harness.canceledActors).toContain(harness.travels[0]?.actor);
			}
			expect(harness.travels.map(({ actor }) => actor.item.id).slice(0, 2)).toEqual([
				a.id,
				b.id,
			]);
			expect(harness.travels.some(({ actor }) => actor.item.id === c.id)).toBe(false);
			harness.travels[1]?.onCompleteFn?.();
			expect(harness.travels.some(({ actor }) => actor.item.id === c.id)).toBe(true);
		}
	});
	it("keeps a shared Move target unchanged until both source flights land", () => {
		const a = createItem(ActorIds.first, boardLocation);
		const b = createItem(ActorIds.second, {
			...boardLocation,
			position: {
				x: 0,
				y: 1,
			},
		});
		const target = createItem(ActorIds.target, {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor: createActor(a),
		});
		Effect.runSync(harness.store.setActorFx(createActor(b)));
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(target.id, target.location, {
				itemUid: Uids.final,
			}),
		];
		const items = [
			a,
			b,
			target,
		].map((item) => createRuntimeItem(item));
		const interacted = (source: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemInteracted,
			space: SurfaceIds.home,
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			via: "move" as const,
			on: "apply" as const,
			interactionUid: Uids.interactionTest,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						interacted(a),
						interacted(b),
					],
					{
						previousItems: items,
						items: [
							items[2]!,
						],
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(2);
		harness.travels[0]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		harness.travels[1]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe(Uids.final);
	});
	it("coalesces fast Move contacts and releases their stale target actors before animations catch up", () => {
		const source = createItem(ActorIds.source, boardLocation);
		const sourceActor = createActor(source);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		let target = createItem(ActorIds.target0, {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const firstTargetActor = createActor(target);
		Effect.runSync(harness.store.setActorFx(firstTargetActor));
		const retiredTargets: TileActor[] = [];
		const contactTargetIds = [
			11001,
			11002,
			11003,
			11004,
			11005,
		];
		for (let index = 0; index < contactTargetIds.length; index += 1) {
			const targetActor = harness.actors.get(target.id);
			if (targetActor !== undefined) retiredTargets.push(targetActor);
			const nextId = contactTargetIds[index];
			if (nextId === undefined) throw new Error("Missing contact target ID");
			const next = createItem(nextId, target.location);
			projectionState.main = [
				source,
				next,
			];
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						index + 2,
						[
							{
								type: GameEventEnumSchema.enum.ItemInteracted,
								space: boardLocation.space,
								sourceItemId: source.id,
								sourceItemUid: source.itemUid,
								targetItemId: target.id,
								targetItemUid: target.itemUid,
								targetLocation: target.location,
								via: "move",
								on: "apply" as const,
								interactionUid: Uids.interactionTest,
							},
							{
								type: GameEventEnumSchema.enum.ItemSpawned,
								itemId: next.id,
								itemUid: next.itemUid,
								originItemId: source.id,
								location: next.location,
							},
						],
						{
							previousItems: [
								createRuntimeItem(source),
								createRuntimeItem(target),
							],
							items: [
								createRuntimeItem(source),
								createRuntimeItem(next),
							],
						},
					),
				),
			);
			expect(harness.actors.size).toBeLessThanOrEqual(4);
			expect(harness.store.exitingActors.size).toBe(0);
			target = next;
		}
		expect(harness.travels).toHaveLength(1);
		expect(firstTargetActor.closed).toBe(false);
		expect(retiredTargets.slice(1, -1).every((actor) => actor.closed)).toBe(true);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels).toHaveLength(2);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.travels).toHaveLength(2);
		harness.travels[1]?.onCompleteFn?.();
		expect(harness.travels).toHaveLength(3);
		expect(harness.disappears).toHaveLength(2);
		for (const departure of harness.disappears) departure.onCompleteFn?.();
		harness.travels[2]?.onCompleteFn?.();
		expect(harness.actors.size).toBe(2);
		expect(harness.store.exitingActors.size).toBe(0);
		expect(harness.actors.get(source.id)).toBe(sourceActor);
	});
	it("retires a transported identity before placing it in another Space", () => {
		const previous = createItem(ActorIds.traveler, boardLocation);
		const destination = createItem(previous.id, {
			...boardLocation,
			space: SurfaceIds.remote,
		});
		const sourceActor = createActor(previous);
		const harness = createReconcilerHarness({
			actor: sourceActor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		projectionState.main = [
			destination,
		];

		Effect.runSync(harness.reconciler.boardArriveFx(transition(2)));

		const destinationActor = harness.actors.get(previous.id);
		expect(destinationActor).toBeDefined();
		expect(destinationActor).not.toBe(sourceActor);
		expect(sourceActor.closed).toBe(true);
		expect(harness.detached).toEqual([
			sourceActor,
		]);
		expect(destinationActor?.container.parent).toBe(harness.layer);
		expect(destinationActor?.container.position).toMatchObject({
			x: 420,
			y: 340,
		});
	});
	it("travels a committed move after its accepted drop releases the held pose", () => {
		const previous = createItem(ActorIds.heldMove, boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem(ActorIds.heldTarget, destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(500, 200, 0);
		const actor = createActor(previous);
		actor.dragging = true;
		actor.container.position.set(240, 130, 0);
		const harness = createReconcilerHarness({
			actor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(previous.id, destination),
			createItem(target.id, {
				...boardLocation,
				position: {
					x: 2,
					y: 0,
				},
			}),
		];

		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));
		expect(actor.container.position).toMatchObject({
			x: 240,
			y: 130,
		});
		expect(harness.travels).toEqual([]);

		actor.dragging = false;
		Effect.runSync(harness.reconciler.settleDroppedActorFx(actor));
		expect(harness.travels).toHaveLength(1);
		expect(harness.hoverClears).toContain(actor);
		expect(actor.container.position).toMatchObject({
			x: 240,
			y: 130,
		});
		expect(actor.container.parent).toBe(harness.transientActorLayer);
		expect(harness.travels[0]?.readTargetFn()).toMatchObject({
			x: 500,
			y: 200,
		});
		const hoverRefreshesBeforeArrival = harness.refreshHover.mock.calls.length;
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.refreshHover).toHaveBeenCalledTimes(hoverRefreshesBeforeArrival + 1);
	});
	it("rolls back an unpublished actor after progress Canvas failure and retains every cleanup cause", () => {
		const existing = createActor(createItem(ActorIds.existing, boardLocation));
		const item = createItem(
			ActorIds.progress,
			{
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			},
			{
				progressRatio: 0.5,
			},
		);
		const harness = createReconcilerHarness({
			actor: existing,
		});
		const created: TileActor[] = [];
		const releaseTextures = vi.fn();
		const cancelReady = vi.fn();
		const disposeProgress = vi.fn();
		const disposeMaterial = vi.fn();
		const detachDefect = new Error("detach failed");
		const geometryDefect = new Error("progress disposal failed");
		const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
		harness.drag.attachActorFx = (actor) =>
			Effect.sync(() => {
				created.push(actor);
				vi.spyOn(actor.currentVisual, "releaseTexturesFn").mockImplementation(
					releaseTextures,
				);
				actor.currentVisual.readyListeners.add({
					onReadyFn: vi.fn(),
					onCancelFn: cancelReady,
				});
				actor.progressBar.geometry.addEventListener("dispose", () => {
					disposeProgress();
					throw geometryDefect;
				});
				actor.progressBar.material.addEventListener("dispose", disposeMaterial);
				// The provisional actor reaches the actual progress failure; ordinary faces stay mocked.
				updateTileActorMock.mockImplementationOnce(updateActorProgressFx);
			});
		const detachFx = harness.drag.detachActorFx;
		harness.drag.detachActorFx = (actor) =>
			detachFx(actor).pipe(Effect.andThen(Effect.die(detachDefect)));
		projectionState.main = [
			existing.item,
			item,
		];
		const result = Effect.runSyncExit(harness.reconciler.hydrateFx(transition(2)));
		expect(Exit.isFailure(result)).toBe(true);
		if (!Exit.isFailure(result)) throw new Error("Expected progress Canvas failure.");
		expect(result.cause.reasons.filter(Cause.isDieReason).map(({ defect }) => defect)).toEqual([
			expect.objectContaining({
				message: "Progress canvas is unavailable.",
			}),
			detachDefect,
			geometryDefect,
		]);
		const actor = created[0];
		if (actor === undefined) throw new Error("Missing provisional actor.");
		expect(canvas).toHaveBeenCalledOnce();
		expect(harness.actors.get(item.id)).toBeUndefined();
		expect(harness.actors.get(existing.item.id)).toBe(existing);
		expect(existing.closed).toBe(false);
		expect(actor.container.parent).toBeNull();
		expect(actor.closed).toBe(true);
		expect(actor.currentVisual.textureState).toBe("destroyed");
		expect(harness.detached).toContain(actor);
		expect(harness.canceledActors).toContain(actor);
		expect(cancelReady).toHaveBeenCalledOnce();
		expect(releaseTextures).toHaveBeenCalledOnce();
		expect(disposeProgress).toHaveBeenCalledOnce();
		expect(disposeMaterial).toHaveBeenCalledOnce();
		Effect.runSync(harness.reconciler.closeFx);
	});

	it("retires an actor interrupted during assistance before store or layer adoption", async () => {
		const existing = createActor(createItem(ActorIds.existing, boardLocation));
		const item = createItem(ActorIds.pending, {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: existing,
		});
		const entered = Effect.runSync(Deferred.make<void>());
		const created: TileActor[] = [];
		const releaseTextures = vi.fn();
		const cancelReady = vi.fn();
		harness.drag.prepareActorAssistanceFx = (actor) =>
			Effect.gen(function* () {
				created.push(actor);
				vi.spyOn(actor.currentVisual, "releaseTexturesFn").mockImplementation(
					releaseTextures,
				);
				actor.currentVisual.readyListeners.add({
					onReadyFn: vi.fn(),
					onCancelFn: cancelReady,
				});
				yield* Deferred.succeed(entered, undefined);
				yield* Effect.never;
			});
		projectionState.main = [
			existing.item,
			item,
		];
		const pending = Effect.runFork(harness.reconciler.hydrateFx(transition(2)));
		try {
			await Effect.runPromise(Deferred.await(entered));
			const actor = created[0];
			if (actor === undefined) throw new Error("Missing provisional actor.");
			expect(actor.container.parent).toBeNull();
			expect(harness.actors.has(item.id)).toBe(false);
			await Effect.runPromise(Fiber.interrupt(pending));
			const result = await Effect.runPromise(Fiber.await(pending));
			expect(Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)).toBe(true);
			expect(actor.closed).toBe(true);
			expect(actor.currentVisual.textureState).toBe("destroyed");
			expect(actor.container.parent).toBeNull();
			expect(harness.actors.has(item.id)).toBe(false);
			expect(harness.actors.get(existing.item.id)).toBe(existing);
			expect(existing.closed).toBe(false);
			expect(harness.detached).toContain(actor);
			expect(harness.canceledActors).toContain(actor);
			expect(cancelReady).toHaveBeenCalledOnce();
			expect(releaseTextures).toHaveBeenCalledOnce();
		} finally {
			await Effect.runPromise(Fiber.interrupt(pending));
			Effect.runSync(harness.reconciler.closeFx);
		}
	});

	it("prepares originated actor assistance before publication and keeps a departing flight noninteractive", () => {
		const origin = createItem(ActorIds.origin, boardLocation);
		const output = createItem(ActorIds.output, {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(origin),
		});
		let prepared = false;
		harness.drag.prepareActorAssistanceFx = (actor) =>
			Effect.sync(() => {
				expect(actor.container.parent).toBeNull();
				actor.assistanceOpacity = 0.5;
				prepared = true;
			});
		projectionState.main = [
			origin,
			output,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: output.id,
						itemUid: output.itemUid,
						originItemId: origin.id,
						location: output.location,
					},
				]),
			),
		);
		const outputActor = harness.actors.get(output.id);
		expect(prepared).toBe(true);
		expect(outputActor?.assistanceOpacity).toBe(0.5);
		expect(outputActor?.interactive).toBe(false);
		projectionState.main = [
			origin,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(outputActor?.interactive).toBe(false);
	});

	it("crossfades an expired owner in place while its other output flies from the captured pose", () => {
		const consumed = createItem(ActorIds.producer, boardLocation);
		const output = createItem(ActorIds.output, boardLocation);
		const distant = createItem(ActorIds.distant, {
			...boardLocation,
			position: {
				x: 2,
				y: 1,
			},
		});
		const outgoing = createActor(consumed);
		outgoing.container.position.set(240, 130, 0);
		const harness = createReconcilerHarness({
			actor: outgoing,
		});
		projectionState.main = [
			output,
			distant,
		];

		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: output.id,
						itemUid: output.itemUid,
						originItemId: consumed.id,
						location: output.location,
					},
					{
						type: GameEventEnumSchema.enum.ItemSpawned,
						itemId: distant.id,
						itemUid: distant.itemUid,
						originItemId: consumed.id,
						location: distant.location,
					},
				]),
			),
		);

		const incoming = harness.actors.get(output.id);
		expect(harness.crossfades).toHaveLength(1);
		expect(harness.crossfades[0]).toMatchObject({
			incoming,
			outgoing,
		});
		expect(harness.disappears).toEqual([]);
		expect(harness.appears).toEqual([]);
		expect(harness.arrivals).toHaveLength(1);
		expect(harness.arrivals[0]).toMatchObject({
			actor: harness.actors.get(distant.id),
			origin: {
				x: 240,
				y: 130,
			},
		});
		expect(harness.actors.has(consumed.id)).toBe(false);
		expect(outgoing.closed).toBe(false);
		harness.crossfades[0]?.onCompleteFn?.();
		expect(outgoing.closed).toBe(true);
		expect(incoming?.closed).toBe(false);
		expect(harness.arrivals[0]?.readTargetFn()).not.toBeNull();
		harness.arrivals[0]?.onCompleteFn?.();
		expect(harness.actors.get(distant.id)?.container.parent).toBe(harness.layer);
	});
	it("replaces an active presentation travel when its canonical destination changes", () => {
		const source = createItem(ActorIds.source, boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		};
		const target = createItem(ActorIds.target, destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(240, 130, 0);
		const harness = createReconcilerHarness({
			actor: createActor(source),
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(source.id, {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			}),
			target,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(2)));
		expect(harness.travels).toHaveLength(1);

		projectionState.main = [
			createItem(source.id, destination),
			createItem(target.id, {
				...boardLocation,
				position: {
					x: 3,
					y: 0,
				},
			}),
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));

		expect(harness.travels).toHaveLength(2);
		expect(harness.travels[1]?.readTargetFn()).toMatchObject({
			x: 240,
			y: 130,
		});
	});
});

describe("main reconciliation / external visible identity", () => {
	it("locates only live canonical actors, pins an exact identity and retires its listener", () => {
		const item = createItem(ActorIds.bird, boardLocation);
		const actor = createActor(item);
		projectionState.main = [
			item,
		];
		const snapshot: GameSceneFrame = transition(1);
		snapshot.board.spaceUid = Uids.pressScene;
		const harness = createReconcilerHarness({
			actor,
		});
		Effect.runSync(harness.reconciler.hydrateFx(snapshot));
		// The visible center includes the actual parent transform and grab pivot.
		harness.layer.position.set(100, 50, 0);
		harness.layer.scale.setScalar(2);
		harness.layer.add(actor.container);
		actor.grabOffset.set(10, 20);
		const retired = createActor(createItem(ActorIds.retired, boardLocation));
		harness.actors.set(retired.item.id, retired);
		const duplicate = createActor(
			createItem(ActorIds.otherBird, {
				...boardLocation,
				position: {
					x: 6,
					y: 0,
				},
			}),
		);
		harness.actors.set(duplicate.item.id, duplicate);
		harness.canonicalItems.set(duplicate.item.id, duplicate.item);
		const query = (overrides: Partial<Omit<LocateRequestSchema.Type, "replyFn">> = {}) => {
			const replies: (LocatedItemSchema.Type | null)[] = [];
			harness.canvas.dispatchEvent(
				new CustomEvent(LocateEvent, {
					detail: {
						space: SurfaceIds.home,
						spaceUid: Uids.pressScene,
						itemUid: item.itemUid,
						near: {
							x: 0.5,
							y: 0.5,
						},
						...overrides,
						replyFn: (location: LocatedItemSchema.Type | null) =>
							replies.push(location),
					} satisfies LocateRequestSchema.Type,
				}),
			);
			return replies;
		};
		try {
			expect(query()).toEqual([
				{
					itemId: item.id,
					itemUid: item.itemUid,
					x: expect.closeTo(800 / 3 / 1280, 12),
					y: expect.closeTo(710 / 3 / 720, 12),
					cell: {
						x: 0,
						y: 0,
					},
					moving: false,
				},
			]);
			expect(
				query({
					near: {
						x: 6.5,
						y: 0.5,
					},
				})[0]?.itemId,
			).toBe(duplicate.item.id);
			harness.canonicalItems.set(item.id, {
				...item,
				location: {
					...boardLocation,
					position: {
						x: 3,
						y: 0,
					},
				},
			});
			expect(
				query({
					itemId: item.id,
				})[0]?.cell,
			).toEqual({
				x: 3,
				y: 0,
			});

			expect(
				query({
					itemId: retired.item.id,
				}),
			).toEqual([
				null,
			]);
			expect(
				query({
					space: SurfaceIds.remote,
				}),
			).toEqual([
				null,
			]);
			expect(
				query({
					spaceUid: Uids.anotherTake,
				}),
			).toEqual([
				null,
			]);
			Effect.runSync(
				harness.animator.animateFx({
					actor,
					channel: "pose",
					durationMs: 100,
					readPoseFn: () => ({
						scale: actor.container.scale.x,
						x: 80,
						y: actor.container.position.y,
					}),
				}),
			);
			expect(query()[0]?.moving).toBe(true);
			harness.canonicalItems.delete(item.id);
			expect(
				query({
					itemId: item.id,
				}),
			).toEqual([
				null,
			]);
			Effect.runSync(harness.reconciler.closeFx);
			expect(query()).toEqual([]);
		} finally {
			Effect.runSync(harness.reconciler.closeFx);
		}
	});
});
