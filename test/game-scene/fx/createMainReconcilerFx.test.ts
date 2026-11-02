import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import type { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";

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
	it("travels a Move interaction source before crossfading its replaced target across later publications", () => {
		const source = createItem("runtime:wolf", boardLocation);
		const targetLocation = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:sheep", targetLocation);
		const replacement = createItem("runtime:eaten", targetLocation, {
			itemUid: "eaten",
		});
		const output = createItem("runtime:key", boardLocation, {
			itemUid: "key",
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
		];
		const runtimeItem = createRuntimeItem;
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(
					2,
					[
						{
							type: GameEventEnumSchema.enum.ItemInteracted,
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							sourceItemId: source.id,
							sourceItemUid: source.itemUid,
							targetItemId: target.id,
							targetItemUid: target.itemUid,
							via: "move",
							on: "apply" as const,
							interactionUid: "interaction:test",
						},
						{
							type: "item:spawned",
							itemId: output.id,
							itemUid: output.itemUid,
							originItemId: target.id,
							location: output.location,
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
		expect(sourceActor.container.destroyed).toBe(false);
		expect(targetActor.item.itemUid).toBe(target.itemUid);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.crossfades).toHaveLength(1);
		expect(harness.crossfades[0]?.outgoing).toBe(targetActor);
		expect(harness.actors.get(replacement.id)?.item).toBe(replacement);
		Effect.runSync(harness.reconciler.reconcileFx(transition(4)));
		expect(targetActor.container.destroyed).toBe(false);
		harness.crossfades[0]?.onCompleteFn?.();
		expect(targetActor.container.destroyed).toBe(true);
		expect(harness.disappears).toHaveLength(1);
		harness.disappears[0]?.onCompleteFn?.();
		expect(sourceActor.container.destroyed).toBe(true);
	});
	it("retires released Move sources on Board arrival or resize without reviving late callbacks", () => {
		for (const mode of [
			"arrival",
			"rebase",
		] as const) {
			const source = createItem("runtime:ghost", boardLocation);
			const target = createItem("runtime:portal", {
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
								space: readSpaceInstanceIdFn({
									spaceUid: "home",
								}),
								sourceItemId: source.id,
								sourceItemUid: source.itemUid,
								targetItemId: target.id,
								targetItemUid: target.itemUid,
								via: "move",
								on: "receive" as const,
								interactionUid: "interaction:test",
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
			Effect.runSync(
				mode === "arrival"
					? harness.reconciler.boardArriveFx(transition(3))
					: harness.reconciler.hydrateFx(transition(3)),
			);
			expect(sourceActor.container.destroyed).toBe(true);
			expect(harness.store.exitingActors.size).toBe(0);
			const arrivedActor = harness.store.actors.get(source.id);
			expect(arrivedActor).toBeDefined();
			projectionState.main = [
				createItem(source.id, moved.location, {
					itemUid: "changed",
				}),
			];
			Effect.runSync(harness.reconciler.reconcileFx(transition(4)));
			expect(arrivedActor?.item.itemUid).toBe("changed");
			harness.travels[0]?.onCompleteFn?.();
			expect(arrivedActor?.item.itemUid).toBe("changed");
			expect(arrivedActor?.container.destroyed).toBe(false);
			expect(harness.store.exitingActors.size).toBe(0);
		}
	});
	it("does not let a later incoming contact block an earlier queued departure", () => {
		for (const settlement of [
			"landing",
			"departure",
			"delivery",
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
			const currentItems =
				settlement === "delivery"
					? [
							createRuntimeItem(a, {
								scope: "delivery",
								phase: "outbound",
								generation: 0,
								remainingDurationMs: 100,
								origin: a.location,
								target: {
									kind: "line-input",
									ownerItemId: b.id,
									inputIndex: 0,
									executionUid: readItemLineUseUidFn({
										type: "production",
										uid: "line:input",
									}),
								},
							}),
							createRuntimeItem(b),
							createRuntimeItem(c),
						]
					: items;
			if (settlement === "delivery")
				projectionState.main = [
					b,
					c,
				];
			const interacted = (source: typeof a, target: typeof a) => ({
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				sourceItemId: source.id,
				sourceItemUid: source.itemUid,
				targetItemId: target.id,
				targetItemUid: target.itemUid,
				via: "move" as const,
				on: "apply" as const,
				interactionUid: "interaction:test",
			});
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						2,
						settlement === "delivery"
							? []
							: [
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
		const interacted = (source: typeof a) => ({
			type: GameEventEnumSchema.enum.ItemInteracted,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: source.id,
			sourceItemUid: source.itemUid,
			targetItemId: target.id,
			targetItemUid: target.itemUid,
			via: "move" as const,
			on: "apply" as const,
			interactionUid: "interaction:test",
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
		expect(targetActor.item.itemUid).toBe("final");
	});
	it("coalesces fast Move contacts and releases their stale target actors before animations catch up", () => {
		const source = createItem("runtime:source", boardLocation);
		const sourceActor = createActor(source);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		let target = createItem("runtime:target:0", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const firstTargetActor = createActor(target);
		Effect.runSync(harness.store.setActorFx(firstTargetActor));
		const retiredTargets: PixiTileActor[] = [];
		for (let index = 0; index < 40; index += 1) {
			const targetActor = harness.actors.get(target.id);
			if (targetActor !== undefined) retiredTargets.push(targetActor);
			const next = createItem(`runtime:target:${index + 1}`, target.location);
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
								interactionUid: "interaction:test",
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
		expect(firstTargetActor.container.destroyed).toBe(false);
		expect(retiredTargets.slice(1, -1).every((actor) => actor.container.destroyed)).toBe(true);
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
	it("retargets delivery generations and keeps the same returned actor safe from obsolete landings", () => {
		const source = createItem("runtime:quick-return", boardLocation);
		const owner = createItem("runtime:owner", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const sourceActor = createActor(source);
		const ownerActor = createActor(owner);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		ownerActor.container.position.set(120, 60);
		vi.spyOn(harness.surface, "readBoardPoseFx").mockImplementation((location) =>
			Effect.succeed({
				layer: harness.layer,
				size: 80,
				x: 40 + location.position.x * 80,
				y: 60 + location.position.y * 80,
			}),
		);
		Effect.runSync(harness.store.setActorFx(ownerActor));
		const outbound = createRuntimeItem(source, {
			scope: "delivery",
			generation: 0,
			remainingDurationMs: 100,
			phase: "outbound",
			origin: boardLocation,
			target: {
				kind: "line-input",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:input",
				}),
				inputIndex: 0,
			},
		});
		projectionState.main = [
			owner,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [], {
					previousItems: [
						createRuntimeItem(source),
						createRuntimeItem(owner),
					],
					items: [
						outbound,
						createRuntimeItem(owner),
					],
				}),
			),
		);
		expect(harness.travels).toHaveLength(1);
		sourceActor.container.position.set(210, 170);
		const returning = createRuntimeItem(source, {
			scope: "delivery",
			generation: 1,
			remainingDurationMs: 100,
			phase: "returning",
			origin: boardLocation,
			returnFrom: owner.location,
		});
		projectionState.main = [];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(3, [], {
					previousItems: [
						outbound,
						createRuntimeItem(owner),
					],
					items: [
						returning,
					],
				}),
			),
		);
		expect(harness.travels).toHaveLength(2);
		expect(harness.travels[1]?.actor).toBe(sourceActor);
		expect(harness.travels[1]?.target).toMatchObject({
			x: 40,
			y: 60,
		});
		expect(harness.travels[0]?.target).toMatchObject({
			x: 120,
			y: 60,
		});
		expect(sourceActor.container.position).toMatchObject({
			x: 210,
			y: 170,
		});
		const departures = harness.disappears.length;
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.disappears).toHaveLength(departures);
		expect(sourceActor.container.destroyed).toBe(false);

		projectionState.main = [
			source,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(4, [], {
					previousItems: [
						returning,
					],
					items: [
						createRuntimeItem(source),
					],
				}),
			),
		);
		expect(harness.actors.get(source.id)).toBe(sourceActor);
		expect(sourceActor.container.destroyed).toBe(false);
		expect(harness.store.exitingActors.has(sourceActor)).toBe(false);
		expect(harness.travels).toHaveLength(3);
		expect(sourceActor.container.position).toMatchObject({
			x: 210,
			y: 170,
		});
		harness.travels[0]?.onCompleteFn?.();
		harness.travels[1]?.onCompleteFn?.();
		expect(harness.disappears).toHaveLength(departures);
		expect(harness.actors.get(source.id)).toBe(sourceActor);
		harness.travels[2]?.onCompleteFn?.();
		expect(sourceActor.container.parent).toBe(harness.layer);
	});
	it("keeps a consumed delivery's removed target visible until arrival and retires both exact actors", () => {
		const source = createItem("runtime:consumed-delivery", boardLocation);
		const owner = createItem("runtime:removed-owner", {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		});
		const sourceActor = createActor(source);
		const ownerActor = createActor(owner);
		const harness = createReconcilerHarness({
			actor: sourceActor,
		});
		Effect.runSync(harness.store.setActorFx(ownerActor));
		const outbound = createRuntimeItem(source, {
			scope: "delivery",
			phase: "outbound",
			generation: 0,
			remainingDurationMs: 100,
			origin: boardLocation,
			target: {
				kind: "line-input",
				ownerItemId: owner.id,
				inputIndex: 0,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:input",
				}),
			},
		});
		projectionState.main = [
			owner,
		];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(2, [], {
					previousItems: [
						createRuntimeItem(source),
						createRuntimeItem(owner),
					],
					items: [
						outbound,
						createRuntimeItem(owner),
					],
				}),
			),
		);
		projectionState.main = [];
		Effect.runSync(
			harness.reconciler.reconcileFx(
				transition(3, [], {
					previousItems: [
						outbound,
						createRuntimeItem(owner),
					],
					items: [],
				}),
			),
		);
		expect(harness.travels).toHaveLength(1);
		expect(harness.disappears).toHaveLength(0);
		expect(harness.actors.get(owner.id)).toBe(ownerActor);
		expect(harness.canonicalItems.size).toBe(0);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.disappears.map(({ actor }) => actor)).toEqual([
			ownerActor,
			sourceActor,
		]);
		for (const departure of harness.disappears) departure.onCompleteFn?.();
		expect(ownerActor.container.destroyed).toBe(true);
		expect(sourceActor.container.destroyed).toBe(true);
		expect(harness.actors.size).toBe(0);
		expect(harness.store.exitingActors.size).toBe(0);
		harness.travels[0]?.onCompleteFn?.();
		expect(harness.disappears).toHaveLength(2);
	});

	it("crossfades an expired owner in place while its other output flies from the captured pose", () => {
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
						type: GameEventEnumSchema.enum.ItemExpired,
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
		projectionState.main = [
			item,
		];
		const snapshot: GameSceneFrame = transition(1);
		snapshot.board.spaceUid = "press-scene";
		const harness = createReconcilerHarness({
			actor,
		});
		Effect.runSync(harness.reconciler.hydrateFx(snapshot));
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
