import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import type { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	createRuntimeItem,
	projectionProbeState as projectionState,
	transition,
} from "./createMainReconcilerFx.test/fixture";

describe("main reconciliation / snapshot ownership", () => {
	it("travels a Move merge source into its target before the ordinary departure fades", () => {
		const source = createItem("runtime:wolf", boardLocation);
		const targetLocation = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:sheep", targetLocation);
		const sourceActor = createActor(source);
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionState.main = [
			createItem(target.id, targetLocation, {
				itemUid: "eaten",
			}),
		];
		const runtimeItem = createRuntimeItem;
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemMerged,
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							action: "consume",
							effect: "replace",
							resultItemUid: "eaten",
							via: "move",
						},
					],
					{
						previousItems: [
							runtimeItem(source),
							runtimeItem(target),
						],
						items: [
							runtimeItem(target),
						],
					},
				),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(harness.travels[0]?.actor).toBe(sourceActor);
		expect(sourceActor.container.parent).toBe(harness.transientActorLayer);
		expect(harness.disappears).toHaveLength(0);
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		harness.travels[0]?.onCompleteFn?.();
		expect(targetActor.item.itemUid).toBe("eaten");
		expect(harness.disappears).toHaveLength(1);
		harness.disappears[0]?.onCompleteFn?.();
		expect(sourceActor.container.destroyed).toBe(true);
	});
	it("releases pending Move contact state when a new Board arrives", () => {
		const source = createItem("runtime:ghost", boardLocation);
		const target = createItem("runtime:portal", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const harness = createReconcilerHarness({
			actor: createActor(source),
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
							type: GameEventEnumSchema.enum.ItemMerged,
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							action: "space",
							effect: "keep",
							via: "move",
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
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		});
		projectionState.main = [
			moved,
		];
		Effect.runSync(harness.reconciler.boardArriveFx(transition(3)));
		const arrivedActor = harness.store.actors.get(source.id);
		expect(arrivedActor).toBeDefined();
		projectionState.main = [
			createItem(source.id, moved.location, {
				itemUid: "changed",
			}),
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(4)));
		expect(arrivedActor?.item.itemUid).toBe("changed");
	});
	it("does not let a later incoming contact block an earlier queued departure", () => {
		for (const settlement of [
			"landing",
			"departure",
		] as const) {
			const a = createItem("runtime:a", boardLocation);
			const b = createItem("runtime:b", {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			});
			const c = createItem("runtime:c", {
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
			const merged = (source: typeof a, target: typeof a) => ({
				type: GameEventEnumSchema.enum.ItemMerged,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				sourceItemId: source.id,
				sourceItemUid: source.itemUid,
				targetItemId: target.id,
				targetItemUid: target.itemUid,
				action: "use" as const,
				effect: "keep" as const,
				via: "move" as const,
			});
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						2,
						[
							merged(a, b),
						],
						{
							previousItems: items,
							items,
						},
					),
				),
			);
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						3,
						[
							merged(b, c),
						],
						{
							previousItems: items,
							items,
						},
					),
				),
			);
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						4,
						[
							merged(c, b),
						],
						{
							previousItems: items,
							items,
						},
					),
				),
			);
			expect(harness.travels.map(({ actor }) => actor.item.id)).toEqual([
				a.id,
			]);
			if (settlement === "landing") harness.travels[0]?.onCompleteFn?.();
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
		}
	});
	it("keeps a shared Move target unchanged until both source flights land", () => {
		const a = createItem("runtime:first", boardLocation);
		const b = createItem("runtime:second", {
			...boardLocation,
			position: {
				x: 0,
				y: 1,
			},
		});
		const target = createItem("runtime:target", {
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
				itemUid: "final",
			}),
		];
		const items = [
			a,
			b,
			target,
		].map((item) => createRuntimeItem(item));
		const merged = (source: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			action: "consume" as const,
			effect: "replace" as const,
			resultItemUid: "final",
			via: "move" as const,
		});
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						merged(a),
						merged(b),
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
		expect(targetActor.item.itemUid).toBe("final");
	});
	it("retires a transported identity before placing it in another Space", () => {
		const previous = createItem("runtime:traveler", boardLocation);
		const destination = createItem(previous.id, {
			...boardLocation,
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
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
		expect(sourceActor.container.destroyed).toBe(true);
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
		const previous = createItem("runtime:held-move", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:held-target", destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(500, 200);
		const actor = createActor(previous);
		actor.dragging = true;
		actor.container.position.set(240, 130);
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
		Effect.runSync(harness.reconciler.hydrateFx(transition(2)));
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
	it("prepares originated actor assistance before publication and keeps a departing flight noninteractive", () => {
		const origin = createItem("runtime:origin", boardLocation);
		const output = createItem("runtime:output", {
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
				actor.lifecycleLayer.alpha = 0.5;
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
		expect(outputActor?.lifecycleLayer.alpha).toBe(0.5);
		expect(outputActor?.container.eventMode).toBe("none");
		projectionState.main = [
			origin,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));
		expect(outputActor?.container.eventMode).toBe("none");
	});
	it("retires an autofill flight before the same identity returns to the Board", () => {
		const source = createItem("runtime:quick-return", boardLocation);
		const owner = createItem("runtime:owner", {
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
		Effect.runSync(harness.store.setActorFx(createActor(owner)));
		projectionState.main = [
			owner,
		];
		const runtimeItem = (location: RuntimeItemSchema.Type["location"]) =>
			createRuntimeItem(source, location);
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [], {
					previousItems: [
						runtimeItem(boardLocation),
					],
					items: [
						runtimeItem({
							scope: "delivery",
							generation: 0,
							remainingDurationMs: 100,
							phase: "outbound",
							origin: boardLocation,
							target: {
								kind: "line-input",
								ownerItemId: owner.id,
								executionUid: readLineExecutionUidFn({
									type: "production",
									uid: "line:input",
								}),
								inputIndex: 0,
							},
						}),
						createRuntimeItem(owner),
					],
				}),
			),
		);
		expect(harness.travels).toHaveLength(1);
		projectionState.main = [
			owner,
			source,
		];
		Effect.runSync(harness.reconciler.reconcileFx(transition(3)));

		expect(sourceActor.container.destroyed).toBe(true);
		expect(harness.canceledActors).toContain(sourceActor);
		expect(harness.actors.get(source.id)).not.toBe(sourceActor);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.disappears).toEqual([]);
	});
	it("crossfades a depleted owner in place while its other output flies from the captured pose", () => {
		const consumed = createItem("runtime:producer", boardLocation);
		const output = createItem("runtime:output", boardLocation);
		const distant = createItem("runtime:distant", {
			...boardLocation,
			position: {
				x: 2,
				y: 1,
			},
		});
		const outgoing = createActor(consumed);
		outgoing.container.position.set(240, 130);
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
						type: GameEventEnumSchema.enum.ItemDepleted,
						itemId: consumed.id,
						itemUid: consumed.itemUid,
						location: consumed.location,
					},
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
		expect(outgoing.container.destroyed).toBe(false);
		harness.crossfades[0]?.onCompleteFn?.();
		expect(outgoing.container.destroyed).toBe(true);
		expect(incoming?.container.destroyed).toBe(false);
		expect(harness.arrivals[0]?.readTargetFn()).not.toBeNull();
		harness.arrivals[0]?.onCompleteFn?.();
		expect(harness.actors.get(distant.id)?.container.parent).toBe(harness.layer);
	});
	it("replaces an active presentation travel when its canonical destination changes", () => {
		const source = createItem("runtime:source", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 2,
				y: 0,
			},
		};
		const target = createItem("runtime:target", destination);
		const targetActor = createActor(target);
		targetActor.dragging = true;
		targetActor.container.position.set(240, 130);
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
		const item = createItem("runtime:bird", boardLocation);
		const actor = createActor(item);
		const snapshot: CommittedTransitionSchema.Type = transition(1);
		snapshot.runtime.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "home",
			})
		] = "press-scene";
		const harness = createReconcilerHarness({
			actor,
			readSnapshotFn: () => snapshot,
		});
		// The visible center includes the actual parent transform and grab pivot.
		harness.layer.position.set(100, 50);
		harness.layer.scale.set(2);
		harness.layer.addChild(actor.container);
		actor.container.pivot.set(10, 20);
		const retired = createActor(createItem("runtime:retired", boardLocation));
		harness.actors.set(retired.item.id, retired);
		const duplicate = createActor(
			createItem("runtime:other-bird", {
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
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						spaceUid: "press-scene",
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
					x: 240 / 1280,
					y: 210 / 720,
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
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				}),
			).toEqual([
				null,
			]);
			expect(
				query({
					spaceUid: "another-take",
				}),
			).toEqual([
				null,
			]);
			Effect.runSync(
				harness.animator.animateFx({
					actor,
					channel: "pose",
					durationMs: 100,
					toX: 80,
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
